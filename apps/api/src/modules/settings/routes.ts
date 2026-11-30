import { Router } from "express";
import { z } from "zod";
import { DEFAULT_BRAND } from "@fermeditech/shared";
import { prisma } from "../../core/db.js";
import { ah, badRequest } from "../../core/errors.js";
import { assertCan, requirePermission } from "../../core/rbac.js";
import { audit } from "../../core/audit.js";
import { NEEDS_MANAGE, PUBLIC_KEYS, SETTING_KEYS, SETTING_SCHEMAS, TEXTS_SCHEMA, type SettingKey } from "./schema.js";
import { getSettingsMap } from "./service.js";
import { enabledLocales } from "../languages/service.js";

export const adminSettingsRouter = Router();

adminSettingsRouter.get(
  "/",
  requirePermission("settings.view"),
  ah(async (_req, res) => {
    const values = await getSettingsMap(SETTING_KEYS);
    values["branding.colors"] = { ...DEFAULT_BRAND, ...(values["branding.colors"] ?? {}) };
    const texts = await prisma.settingTranslation.findMany({ where: { settingKey: "general.texts" } });
    res.json({ values, texts: Object.fromEntries(texts.map((t) => [t.locale, t.value])) });
  }),
);

adminSettingsRouter.put(
  "/:key",
  requirePermission("settings.edit"),
  ah(async (req, res) => {
    const key = req.params.key as SettingKey;
    if (!SETTING_KEYS.includes(key)) throw badRequest("Unknown setting");
    if (NEEDS_MANAGE.includes(key)) assertCan(req, "settings.manage");
    const value = SETTING_SCHEMAS[key].parse(req.body);
    const before = await prisma.setting.findUnique({ where: { key } });
    await prisma.setting.upsert({
      where: { key },
      create: { key, group: key.split(".")[0]!, value, isPublic: PUBLIC_KEYS.includes(key), updatedBy: req.auth!.user.id },
      update: { value, updatedBy: req.auth!.user.id },
    });
    await audit(req, "settings.update", "setting", key, { before: before?.value, after: value });
    res.json({ key, value });
  }),
);

adminSettingsRouter.put(
  "/texts/:locale",
  requirePermission("settings.edit"),
  ah(async (req, res) => {
    const locale = z.string().parse(req.params.locale);
    if (!(await enabledLocales(true)).includes(locale)) throw badRequest("Unknown language");
    const value = TEXTS_SCHEMA.parse(req.body);
    await prisma.setting.upsert({
      where: { key: "general.texts" },
      create: { key: "general.texts", group: "general", isPublic: true },
      update: {},
    });
    await prisma.settingTranslation.upsert({
      where: { settingKey_locale: { settingKey: "general.texts", locale } },
      create: { settingKey: "general.texts", locale, value },
      update: { value },
    });
    await audit(req, "settings.texts_update", "setting", `general.texts:${locale}`, value);
    res.json({ locale, value });
  }),
);
