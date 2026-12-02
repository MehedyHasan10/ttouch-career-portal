
"use client";

import { useEffect } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import {
  Bold,
  Italic,
  List,
  ListOrdered,
  Heading2,
  Heading3,
  Undo2,
  Redo2,
  Link2,
  Unlink,
  RemoveFormatting,
} from "lucide-react";
import { useDialog } from "@/lib/dialog";

type Props = {
  value: string;
  onChange: (html: string) => void;
  disabled?: boolean;
};

export default function JobDescriptionEditor({
  value,
  onChange,
  disabled = false,
}: Props) {
  const dialog = useDialog();
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        link: false,
      }),
      Link.configure({
        openOnClick: false,
        autolink: true,
        linkOnPaste: true,
        HTMLAttributes: {
          rel: "noopener noreferrer nofollow",
          target: "_blank",
        },
      }),
    ],
    content: value || "<p></p>",
    editable: !disabled,
    editorProps: {
      attributes: {
        class:
          "min-h-[220px] max-w-none px-4 py-4 text-sm leading-7 text-slate-800 outline-none [&_h2]:mb-2 [&_h2]:mt-4 [&_h2]:text-xl [&_h2]:font-bold [&_h3]:mb-2 [&_h3]:mt-3 [&_h3]:text-lg [&_h3]:font-semibold [&_ul]:ml-6 [&_ul]:list-disc [&_ol]:ml-6 [&_ol]:list-decimal [&_li]:my-1 [&_p]:my-2 [&_a]:text-primary-700 [&_a]:underline",
        "aria-label": "Job description rich text editor",
      },
    },
    onUpdate: ({ editor }) => {
      onChange(editor.getHTML());
    },
  });

  useEffect(() => {
    if (!editor) return;

    const html = value || "<p></p>";

    if (editor.getHTML() !== html) {
      editor.commands.setContent(html, {
        emitUpdate: false,
      });
    }
  }, [editor, value]);

  useEffect(() => {
    editor?.setEditable(!disabled);
  }, [editor, disabled]);

  if (!editor) {
    return (
      <div className="min-h-[260px] animate-pulse rounded-xl border border-slate-200 bg-slate-50" />
    );
  }

  const tools = [
    {
      label: "Bold",
      Icon: Bold,
      active: editor.isActive("bold"),
      run: () => editor.chain().focus().toggleBold().run(),
    },
    {
      label: "Italic",
      Icon: Italic,
      active: editor.isActive("italic"),
      run: () => editor.chain().focus().toggleItalic().run(),
    },
    {
      label: "Heading 2",
      Icon: Heading2,
      active: editor.isActive("heading", { level: 2 }),
      run: () =>
        editor.chain().focus().toggleHeading({ level: 2 }).run(),
    },
    {
      label: "Heading 3",
      Icon: Heading3,
      active: editor.isActive("heading", { level: 3 }),
      run: () =>
        editor.chain().focus().toggleHeading({ level: 3 }).run(),
    },
    {
      label: "Bullet list",
      Icon: List,
      active: editor.isActive("bulletList"),
      run: () =>
        editor.chain().focus().toggleBulletList().run(),
    },
    {
      label: "Numbered list",
      Icon: ListOrdered,
      active: editor.isActive("orderedList"),
      run: () =>
        editor.chain().focus().toggleOrderedList().run(),
    },
    {
      label: "Remove formatting",
      Icon: RemoveFormatting,
      active: false,
      run: () =>
        editor.chain().focus().unsetAllMarks().clearNodes().run(),
    },
    {
      label: "Undo",
      Icon: Undo2,
      active: false,
      run: () => editor.chain().focus().undo().run(),
    },
    {
      label: "Redo",
      Icon: Redo2,
      active: false,
      run: () => editor.chain().focus().redo().run(),
    },
  ];

  async function addLink() {
    if (!editor || disabled) return;

    const existing = editor.getAttributes("link").href as string | undefined;
    // The dialog takes focus; put the selection back afterwards.
    const { from, to } = editor.state.selection;
    const url = await dialog.prompt({
      title: existing ? "Edit link" : "Add a link",
      inputLabel: "Link URL",
      inputType: "url",
      defaultValue: existing || "https://",
      placeholder: "https://example.com",
      message: "Leave it empty to remove the link.",
      confirmLabel: "Apply",
      validate: (value) => {
        const trimmed = value.trim();
        if (!trimmed) return null; // empty removes the link
        try {
          const parsed = new URL(trimmed);
          return ["http:", "https:"].includes(parsed.protocol) ? null : "Use a link that starts with http:// or https://";
        } catch {
          return "Enter a valid link, e.g. https://example.com";
        }
      },
    });

    if (url === null) {
      editor.chain().focus().setTextSelection({ from, to }).run();
      return;
    }

    if (!url.trim()) {
      editor.chain().focus().setTextSelection({ from, to }).extendMarkRange("link").unsetLink().run();
      return;
    }

    editor
      .chain()
      .focus()
      .setTextSelection({ from, to })
      .extendMarkRange("link")
      .setLink({ href: new URL(url.trim()).toString() })
      .run();
  }

  return (
    <div className="mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white transition focus-within:border-primary-400 focus-within:ring-4 focus-within:ring-primary-50">
      <div
        className="flex flex-wrap items-center gap-1 border-b border-slate-200 bg-slate-50 p-2"
        role="toolbar"
        aria-label="Description formatting"
      >
        {tools.slice(0, 6).map(({ label, Icon, active, run }) => (
          <button
            key={label}
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={active}
            disabled={disabled}
            onClick={run}
            className={`rounded-lg p-2 transition disabled:opacity-40 ${
              active
                ? "bg-primary-100 text-primary-700"
                : "text-slate-600 hover:bg-white hover:text-primary-700"
            }`}
          >
            <Icon size={17} />
          </button>
        ))}

        <span className="mx-1 h-6 w-px bg-slate-200" />

        <button
          type="button"
          title="Add link"
          aria-label="Add link"
          disabled={disabled}
          onClick={addLink}
          className="rounded-lg p-2 text-slate-600 hover:bg-white disabled:opacity-40"
        >
          <Link2 size={17} />
        </button>

        <button
          type="button"
          title="Remove link"
          aria-label="Remove link"
          disabled={disabled}
          onClick={() =>
            editor.chain().focus().unsetLink().run()
          }
          className="rounded-lg p-2 text-slate-600 hover:bg-white disabled:opacity-40"
        >
          <Unlink size={17} />
        </button>

        <span className="mx-1 h-6 w-px bg-slate-200" />

        {tools.slice(6).map(({ label, Icon, run }) => (
          <button
            key={label}
            type="button"
            title={label}
            aria-label={label}
            disabled={disabled}
            onClick={run}
            className="rounded-lg p-2 text-slate-600 hover:bg-white disabled:opacity-40"
          >
            <Icon size={17} />
          </button>
        ))}
      </div>

      <EditorContent editor={editor} />

      <div className="border-t border-slate-100 px-4 py-2 text-xs text-slate-400">
        Format responsibilities, qualifications, and benefits. Links must use
        HTTPS or HTTP.
      </div>
    </div>
  );
}
