"use client";
// Rich-text editor. Output is HTML that the API sanitizes with a strict allow-list.
import { useEditor, EditorContent, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useId } from "react";

function Btn({ editor, label, run, active }: { editor: Editor; label: string; run: () => void; active?: boolean }) {
  return (
    <button type="button" aria-pressed={active ? "true" : "false"} onMouseDown={(e) => e.preventDefault()} onClick={run} title={label} aria-label={label} disabled={!editor.isEditable}>
      {label.length <= 3 ? label : label.split(" ")[0]}
    </button>
  );
}

export function RichTextEditor({ label, value, onChange }: { label: string; value: string; onChange: (html: string) => void }) {
  const id = useId();
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
        codeBlock: false,
        link: { openOnClick: false, autolink: true, protocols: ["https", "mailto", "tel"] },
      }),
    ],
    content: value,
    editorProps: { attributes: { "aria-labelledby": id, role: "textbox", "aria-multiline": "true" } },
    onUpdate: ({ editor }) => onChange(editor.getHTML()),
  });

  // Keep in sync when the value is replaced from outside (e.g. version restore, language switch).
  useEffect(() => {
    if (editor && value !== editor.getHTML()) editor.commands.setContent(value, { emitUpdate: false });
  }, [value, editor]);

  const setLink = () => {
    if (!editor) return;
    const prev = editor.getAttributes("link").href as string | undefined;
    const url = window.prompt("Link address (https://…, /nl/page, mailto: or tel:). Leave empty to remove.", prev ?? "");
    if (url === null) return;
    if (url === "") editor.chain().focus().unsetLink().run();
    else if (/^(https:\/\/|\/|mailto:|tel:)/.test(url)) editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
    else window.alert("Links must start with https://, /, mailto: or tel:");
  };

  return (
    <div className="field">
      <span className="label" id={id}>{label}</span>
      <div className="rte">
        {editor ? (
          <div className="rte-toolbar" role="toolbar" aria-label={`${label} formatting`}>
            <Btn editor={editor} label="H2" active={editor.isActive("heading", { level: 2 })} run={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} />
            <Btn editor={editor} label="H3" active={editor.isActive("heading", { level: 3 })} run={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} />
            <Btn editor={editor} label="B" active={editor.isActive("bold")} run={() => editor.chain().focus().toggleBold().run()} />
            <Btn editor={editor} label="I" active={editor.isActive("italic")} run={() => editor.chain().focus().toggleItalic().run()} />
            <Btn editor={editor} label="Bulleted list" active={editor.isActive("bulletList")} run={() => editor.chain().focus().toggleBulletList().run()} />
            <Btn editor={editor} label="Numbered list" active={editor.isActive("orderedList")} run={() => editor.chain().focus().toggleOrderedList().run()} />
            <Btn editor={editor} label="Quote" active={editor.isActive("blockquote")} run={() => editor.chain().focus().toggleBlockquote().run()} />
            <Btn editor={editor} label="Link" active={editor.isActive("link")} run={setLink} />
            <Btn editor={editor} label="Undo" run={() => editor.chain().focus().undo().run()} />
            <Btn editor={editor} label="Redo" run={() => editor.chain().focus().redo().run()} />
          </div>
        ) : null}
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
