"use client";

import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import { useEffect } from "react";
import {
  Bold,
  Italic,
  Heading2,
  List,
  ListOrdered,
  Link2,
  Undo2,
  Redo2,
} from "lucide-react";
import { useDialog } from "@/lib/dialog";

type Props = {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
};

export default function ExamRichTextEditor({
  value,
  onChange,
  placeholder = "Write your content...",
}: Props) {
  const dialog = useDialog();
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        link: false,
      }),
      Link.configure({
        openOnClick: false,
      }),
    ],
    content: value || "",
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class:
          "min-h-[135px] max-w-none px-4 py-3 text-sm leading-7 text-slate-800 outline-none [&_h2]:my-2 [&_h2]:text-lg [&_h2]:font-bold [&_ul]:ml-5 [&_ul]:list-disc [&_ol]:ml-5 [&_ol]:list-decimal [&_a]:text-primary-600 [&_a]:underline",
        "data-placeholder": placeholder,
      },
    },
    onUpdate: ({ editor }) => {
      onChange(editor.getHTML());
    },
  });

  useEffect(() => {
    if (editor && editor.getHTML() !== value) {
      editor.commands.setContent(value || "", {
        emitUpdate: false,
      });
    }
  }, [editor, value]);

  const addLink = async () => {
    if (!editor) return;

    const current = editor.getAttributes("link").href || "";
    // The dialog takes focus; put the selection back afterwards.
    const { from, to } = editor.state.selection;
    const url = await dialog.prompt({
      title: current ? "Edit link" : "Add a link",
      inputLabel: "Link URL",
      inputType: "url",
      defaultValue: current || "https://",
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
  };

  const items = [
    {
      name: "Bold",
      Icon: Bold,
      active: editor?.isActive("bold"),
      run: () => editor?.chain().focus().toggleBold().run(),
    },
    {
      name: "Italic",
      Icon: Italic,
      active: editor?.isActive("italic"),
      run: () => editor?.chain().focus().toggleItalic().run(),
    },
    {
      name: "Heading",
      Icon: Heading2,
      active: editor?.isActive("heading", { level: 2 }),
      run: () => editor?.chain().focus().toggleHeading({ level: 2 }).run(),
    },
    {
      name: "Bullets",
      Icon: List,
      active: editor?.isActive("bulletList"),
      run: () => editor?.chain().focus().toggleBulletList().run(),
    },
    {
      name: "Numbers",
      Icon: ListOrdered,
      active: editor?.isActive("orderedList"),
      run: () => editor?.chain().focus().toggleOrderedList().run(),
    },
    {
      name: "Link",
      Icon: Link2,
      active: editor?.isActive("link"),
      run: addLink,
    },
    {
      name: "Undo",
      Icon: Undo2,
      active: false,
      run: () => editor?.chain().focus().undo().run(),
    },
    {
      name: "Redo",
      Icon: Redo2,
      active: false,
      run: () => editor?.chain().focus().redo().run(),
    },
  ];

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white focus-within:border-primary-400 focus-within:ring-2 focus-within:ring-primary-100">
      <div className="flex flex-wrap gap-1 border-b border-slate-100 bg-slate-50 px-2 py-2">
        {items.map(({ name, Icon, active, run }) => (
          <button
            key={name}
            type="button"
            title={name}
            aria-label={name}
            aria-pressed={!!active}
            onClick={run}
            disabled={!editor}
            className={`flex h-8 w-8 items-center justify-center rounded-md transition ${
              active
                ? "bg-primary-100 text-primary-700"
                : "text-slate-600 hover:bg-slate-200"
            }`}
          >
            <Icon size={16} />
          </button>
        ))}
      </div>

      <EditorContent editor={editor} />
    </div>
  );
}
