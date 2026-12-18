import { fileKind } from "../lib/fileTypes";

export default function FileIcon({ name, contentType, size = "md" }) {
  const { icon: Icon, tone } = fileKind(name, contentType);
  const sizes = {
    md: "h-10 w-10 rounded-ui [&>svg]:h-5 [&>svg]:w-5",
    xl: "h-20 w-20 rounded-card [&>svg]:h-10 [&>svg]:w-10",
  };
  return (
    <span className={`inline-flex shrink-0 items-center justify-center ${tone} ${sizes[size]}`} aria-hidden="true">
      <Icon strokeWidth={1.8} />
    </span>
  );
}
