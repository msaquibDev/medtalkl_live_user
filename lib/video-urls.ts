export function videoEmbedUrl(link: string, autoplay = false) {
  try {
    const url = new URL(link);
    const hostname = url.hostname.toLowerCase().replace(/^www\./, "");
    if (hostname === "youtu.be") {
      const id = url.pathname.split("/").filter(Boolean)[0];
      if (id) {
        const embed = new URL(`https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}`);
        if (autoplay) embed.searchParams.set("autoplay", "1");
        return embed.toString();
      }
    }
    if (
      hostname === "youtube.com" ||
      hostname.endsWith(".youtube.com") ||
      hostname === "youtube-nocookie.com"
    ) {
      const id =
        url.searchParams.get("v") ||
        url.pathname.match(/^\/(?:live|shorts|embed|v)\/([^/]+)/i)?.[1];
      if (id) {
        const embed = new URL(`https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}`);
        if (autoplay) embed.searchParams.set("autoplay", "1");
        return embed.toString();
      }
    }
    if (hostname === "vimeo.com" || hostname.endsWith(".vimeo.com")) {
      const id = url.pathname.split("/").filter(Boolean).pop();
      if (id && /^\d+$/.test(id)) {
        const embed = new URL(`https://player.vimeo.com/video/${id}`);
        const privacyHash = url.searchParams.get("h");
        if (privacyHash) embed.searchParams.set("h", privacyHash);
        if (autoplay) embed.searchParams.set("autoplay", "1");
        return embed.toString();
      }
    }
  } catch {
    return link;
  }
  return link;
}

export function isDirectVideoUrl(link: string) {
  try {
    const pathname = new URL(link).pathname.toLowerCase();
    return /\.(mp4|webm|ogg)$/.test(pathname);
  } catch {
    return false;
  }
}

export function isHlsStreamUrl(link: string) {
  try {
    return new URL(link).pathname.toLowerCase().endsWith(".m3u8");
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
