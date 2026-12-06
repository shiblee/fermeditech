#!/usr/bin/env python3
"""Generates app/Models/*.php from the Prisma schema (apps/api/prisma/schema.prisma), the source of the
55 tables. Each model gets its table, key type, timestamps, casts, relations named as in the schema, and
API_FIELDS (column => JSON field name) so toApi() returns the same JSON as the Node.js version.
Run: python3 tools/generate-models.py   (overwrites the generated models; keep custom logic in services)."""
import re, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCHEMA = os.path.join(ROOT, "..", "api", "prisma", "schema.prisma")
OUT = os.path.join(ROOT, "app", "Models")

src = open(SCHEMA).read()
enums = set(re.findall(r"^enum (\w+) \{", src, re.M))
blocks = dict(re.findall(r"^model (\w+) \{(.*?)^\}", src, re.M | re.S))

def snake(name):
    return re.sub(r"(?<!^)(?=[A-Z])", "_", name).lower()

models = {}
for name, body in blocks.items():
    m = {"name": name, "fields": [], "table": None, "compound_id": None}
    for line in body.split("\n"):
        line = line.split("//")[0].strip()
        if not line:
            continue
        if line.startswith("@@map"):
            m["table"] = re.search(r'"(.+)"', line).group(1)
            continue
        if line.startswith("@@id"):
            m["compound_id"] = re.search(r"\[([^\]]+)\]", line).group(1)
            continue
        if line.startswith("@@"):
            continue
        parts = line.split()
        if len(parts) < 2:
            continue
        fname, ftype = parts[0], parts[1]
        attrs = " ".join(parts[2:])
        f = {"name": fname, "list": ftype.endswith("[]"), "optional": ftype.endswith("?")}
        f["type"] = ftype.rstrip("[]?")
        mm = re.search(r'@map\("([^"]+)"\)', attrs)
        f["column"] = mm.group(1) if mm else fname
        f["id"] = "@id" in attrs
        f["default"] = re.search(r"@default\(([^)]*\)?)\)", attrs)
        f["updatedAt"] = "@updatedAt" in attrs
        rel = re.search(r"@relation\(([^)]*)\)", attrs)
        f["relation"] = rel.group(1) if rel else None
        m["fields"].append(f)
    m["table"] = m["table"] or name
    models[name] = m

def rel_name(r):
    if not r:
        return None
    mm = re.match(r'\s*"([^"]+)"', r) or re.search(r'name:\s*"([^"]+)"', r)
    return mm.group(1) if mm else None

def col_of(model, field_name):
    for f in models[model]["fields"]:
        if f["name"] == field_name:
            return f["column"]
    raise KeyError((model, field_name))

def php_model(m):
    name = m["name"]
    scal = [f for f in m["fields"] if f["type"] not in models]
    rels = [f for f in m["fields"] if f["type"] in models]
    idf = next((f for f in scal if f["id"]), None)
    lines = []
    props = []
    uses_uuids = False
    if m["compound_id"]:
        props.append("    public $incrementing = false;\n\n    protected $primaryKey = null;")
    elif idf:
        d = idf["default"].group(1) if idf["default"] else ""
        if "autoincrement" in d:
            props.append("    public $incrementing = true;\n\n    protected $keyType = 'int';")
        elif "uuid" in d:
            uses_uuids = True
        else:
            props.append("    public $incrementing = false;\n\n    protected $keyType = 'string';")
        if idf["column"] != "id":
            props.append(f"    protected $primaryKey = '{idf['column']}';")
    has_created = any(f["column"] == "created_at" for f in scal)
    has_updated = any(f["column"] == "updated_at" for f in scal)
    if not has_created and not has_updated:
        props.append("    public $timestamps = false;")
    else:
        if not has_created:
            props.append("    const CREATED_AT = null;")
        if not has_updated:
            props.append("    const UPDATED_AT = null;")
    props.append(f"    protected $table = '{m['table']}';")
    casts = {}
    for f in scal:
        t = f["type"]
        cast = {"Boolean": "boolean", "DateTime": "datetime", "Json": "\\App\\Casts\\Json::class", "Int": "integer", "Float": "float", "Decimal": "string", "BigInt": "integer"}.get(t)
        if cast and not (f["id"] and t in ("Int", "BigInt")):
            casts[f["column"]] = cast
    api_fields = {f["column"]: f["name"] for f in scal}
    rel_methods = []
    rel_api = {}
    for f in rels:
        target = f["type"]
        rn = rel_name(f["relation"])
        if f["relation"] and "fields:" in f["relation"]:
            fk = re.search(r"fields:\s*\[([^\]]+)\]", f["relation"]).group(1).split(",")
            ref = re.search(r"references:\s*\[([^\]]+)\]", f["relation"]).group(1).split(",")
            if len(fk) != 1:
                continue
            fkcol = col_of(name, fk[0].strip())
            refcol = col_of(target, ref[0].strip())
            rel_methods.append(f"    public function {f['name']}(): Relations\\BelongsTo\n    {{\n        return $this->belongsTo({target}::class, '{fkcol}', '{refcol}');\n    }}")
        else:
            # the other side holds the foreign key
            back = [g for g in models[target]["fields"] if g["type"] == name and g["relation"] and "fields:" in g["relation"] and rel_name(g["relation"]) == rn]
            if len(back) != 1:
                continue
            g = back[0]
            fk = re.search(r"fields:\s*\[([^\]]+)\]", g["relation"]).group(1).split(",")
            ref = re.search(r"references:\s*\[([^\]]+)\]", g["relation"]).group(1).split(",")
            if len(fk) != 1:
                continue
            fkcol = col_of(target, fk[0].strip())
            localcol = col_of(name, ref[0].strip())
            kind = "HasMany" if f["list"] else "HasOne"
            method = "hasMany" if f["list"] else "hasOne"
            rel_methods.append(f"    public function {f['name']}(): Relations\\{kind}\n    {{\n        return $this->{method}({target}::class, '{fkcol}', '{localcol}');\n    }}")
        rel_api[f["name"]] = f["name"]
    out = ["<?php", "", "// Generated by tools/generate-models.py from apps/api/prisma/schema.prisma. Do not edit by hand.", "", "namespace App\\Models;", ""]
    if rel_methods:
        out += ["use Illuminate\\Database\\Eloquent\\Relations;", ""]
    out += [f"class {name} extends Model", "{"]
    if not uses_uuids:
        out += ["    public function uniqueIds(): array\n    {\n        return [];\n    }", ""]
    for p in props:
        out += [p, ""]
    out.append("    /** Column => JSON field name, as the Node.js version returned it. */")
    out.append("    public const API_FIELDS = [")
    for c, n in api_fields.items():
        out.append(f"        '{c}' => '{n}',")
    out += ["    ];", ""]
    if casts:
        out.append("    protected function casts(): array\n    {\n        return [")
        for c, k in casts.items():
            out.append(f"            '{c}' => {k if k.endswith('::class') else repr(k)},")
        out += ["        ];\n    }", ""]
    out += [r + "\n" for r in rel_methods]
    while out[-1] == "":
        out.pop()
    out[-1] = out[-1].rstrip("\n")
    out += ["}", ""]
    return "\n".join(out)

for name, m in models.items():
    open(os.path.join(OUT, f"{name}.php"), "w").write(php_model(m))
print(f"generated {len(models)} models")
