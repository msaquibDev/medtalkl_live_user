export function videoEmbedUrl(link: string) {
  try {
    const url = new URL(link);
    if (url.hostname.includes("youtu.be"))
      return `https://www.youtube-nocookie.com/embed/${url.pathname.slice(1)}`;
    if (url.hostname.includes("youtube.com")) {
      const id = url.searchParams.get("v");
      if (id) return `https://www.youtube-nocookie.com/embed/${id}`;
      if (url.pathname.startsWith("/embed/")) return link;
    }
    if (url.hostname.includes("vimeo.com")) {
      const id = url.pathname.split("/").filter(Boolean).pop();
      if (id) return `https://player.vimeo.com/video/${id}`;
    }
  } catch {
    return link;
  }
  return link;
}

export function isDirectVideoUrl(link: string) {
  try {
    const pathname = new URL(link).pathname.toLowerCase();
    return /\.(mp4|webm|ogg|m3u8)$/.test(pathname);
  } catch {
    return false;
  }
}

export function isHttpStreamUrl(link: string) {
  try {
    const url = new URL(link);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}
