import { useEffect, useId, useRef } from "react";
import Quill from "quill";
import "quill/dist/quill.snow.css";

const CUSTOM_FONTS = [
  "dm-sans",
  "manrope",
  "open-sans",
  "roboto",
  "monda",
  "inter",
];

const Font = Quill.import("formats/font") as {
  whitelist: string[];
};

Font.whitelist = CUSTOM_FONTS;

Quill.register("formats/font", Font, true);

const TOOLBAR = [
  [{ font: CUSTOM_FONTS }],
  [{ header: [1, 2, 3, 4, 5, false] }],
  [{ color: ["#4b0082", "#c4c4c4"] }],
  ["clean"],
  [{ header: 1 }, { header: 2 }],
  ["bold", "italic", "underline", "strike", "blockquote"],
  [{ list: "ordered" }, { list: "bullet" }, { indent: "-1" }, { indent: "+1" }],
  ["link", "image"],
];

interface QuillEditorProps {
  label: string;
  handleEditorChange: (value: string) => void;
  value: string;
}

const QuillEditor = ({
  label,
  handleEditorChange,
  value,
}: QuillEditorProps) => {
  const editorId = useId();

  const containerRef = useRef<HTMLDivElement>(null);
  const quillRef = useRef<Quill | null>(null);

  const callbackRef = useRef(handleEditorChange);
  const lastHtmlRef = useRef<string | null>(null);

  useEffect(() => {
    callbackRef.current = handleEditorChange;
  }, [handleEditorChange]);

  useEffect(() => {
    const container = containerRef.current;

    if (!container) {
      return;
    }

    const editorElement = document.createElement("div");

    container.appendChild(editorElement);

    const quill = new Quill(editorElement, {
      theme: "snow",
      placeholder: "Write your blog content here...",
      modules: {
        toolbar: TOOLBAR,
      },
      formats: [
        "font",
        "header",
        "color",
        "bold",
        "italic",
        "underline",
        "strike",
        "blockquote",
        "list",
        "indent",
        "link",
        "image",
      ],
    });

    quillRef.current = quill;

    quill.root.style.minHeight = "20vh";

    quill.root.setAttribute("id", `${editorId}-content`);
    quill.root.setAttribute("role", "textbox");
    quill.root.setAttribute("aria-multiline", "true");

    let fieldCounter = 0;

    const identifyFields = () => {
      const fields = container.querySelectorAll<
        HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
      >("input, select, textarea");

      fields.forEach((field) => {
        if (!field.id) {
          fieldCounter += 1;
          field.id = `${editorId}-field-${fieldCounter}`;
        }

        if (!field.hasAttribute("aria-label")) {
          if (field.classList.contains("ql-font")) {
            field.setAttribute("aria-label", "Font family");
          } else if (field.classList.contains("ql-header")) {
            field.setAttribute("aria-label", "Heading level");
          } else if (field.classList.contains("ql-color")) {
            field.setAttribute("aria-label", "Text colour");
          } else if (field.classList.contains("ql-image")) {
            field.setAttribute("aria-label", "Insert image");
          } else if (field.closest(".ql-tooltip")) {
            field.setAttribute("aria-label", "Link or media URL");
          }
        }
      });
    };

    identifyFields();

    const observer = new MutationObserver(() => {
      identifyFields();
    });

    observer.observe(container, {
      childList: true,
      subtree: true,
    });

    const onTextChange = () => {
      const html = quill.getLength() <= 1 ? "" : quill.getSemanticHTML();

      lastHtmlRef.current = html;

      callbackRef.current(html);
    };

    quill.on("text-change", onTextChange);

    return () => {
      observer.disconnect();

      quill.off("text-change", onTextChange);

      quill.disable();

      container.replaceChildren();

      quillRef.current = null;
      lastHtmlRef.current = null;
    };
  }, [editorId]);

  useEffect(() => {
    const quill = quillRef.current;

    if (!quill) {
      return;
    }

    const incomingValue = typeof value === "string" ? value : "";

    if (incomingValue === lastHtmlRef.current) {
      return;
    }

    const delta = quill.clipboard.convert({
      html: incomingValue,
    });

    quill.setContents(delta, "silent");

    lastHtmlRef.current = incomingValue;
  }, [value]);

  useEffect(() => {
    const quill = quillRef.current;

    if (quill) {
      quill.root.setAttribute("aria-label", label);
    }
  }, [label]);

  return (
    <div className="flex flex-col gap-[24px] pb-[32px]">
      <div className="font-Manrope font-bold text-[16px] sm:text-[24px] leading-[33px] text-[#01248c] capitalize">
        {label}
      </div>

      <div ref={containerRef} className="min-h-[20vh] bg-white" />
    </div>
  );
};

export default QuillEditor;
