import { siteConfig } from "@/config/site.config";

// Message, comment and post images are private: they load through /api/file,
// which checks who is asking. Full URLs (GIF links, previews) pass through.
export function fileUrl(path: string, type: "message" | "comment" | "post") {
  if (!path) return "";
  if (/^(https?:|blob:|data:)/.test(path)) return path;
  const clean = encodeURIComponent(path.replace(/^\/+/, ""));
  return `${siteConfig.domain}/api/file?filetype=${type}&path=${clean}`;
}
