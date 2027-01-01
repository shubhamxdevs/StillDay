export const limit = 1200000;
export const stamp = (start, day) =>
  new Date(Date.parse(start) + (day - 1) * 86400000).toISOString().slice(0, 10);
export const label = (
  start,
  day,
  opts = { day: "numeric", month: "short", year: "numeric" },
) =>
  new Date(stamp(start, day)).toLocaleDateString("en-GB", {
    ...opts,
    timeZone: "UTC",
  });
export const dayNum = (start, value) =>
  Math.round((Date.parse(value) - Date.parse(start)) / 86400000) + 1;
export const fmt = (n) => String(n).padStart(3, "0");
export const src = (photo, thumb = false) =>
  "/api/photo/" +
  photo.day +
  "?v=" +
  photo.revision +
  (thumb ? "&thumb=1" : "");
export async function request(url, method = "GET", body, revision) {
  const headers = { "X-Stillday": "1" };
  if (body instanceof Blob) headers["Content-Type"] = "image/jpeg";
  else if (body) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(body);
  }
  if (revision) headers["If-Match"] = revision;
  let res;
  try {
    res = await fetch("/api/" + url, {
      method,
      body,
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(90000),
    });
  } catch {
    throw Error("Can’t reach Stillday. Check your connection and try again.");
  }
  if (res.status === 401 && url !== "login")
    window.dispatchEvent(new Event("still-expired"));
  const data = await res.json().catch(() => null);
  if (!res.ok || !data)
    throw Error(data?.error || "The server didn’t reply. Please retry.");
  return data;
}
async function decode(file) {
  if (file.size > 60000000)
    throw Error("Choose a photo smaller than 60 MB before compression.");
  if (/svg|gif/i.test(file.type))
    throw Error("Choose a still photo, such as JPEG, PNG or WebP.");
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    const image = new Image(),
      url = URL.createObjectURL(file);
    try {
      image.src = url;
      await image.decode();
      return image;
    } catch {
      throw Error("This device couldn’t open the photo. Try a JPEG or PNG.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}
export async function prepare(file) {
  const img = await decode(file);
  const cv = document.createElement("canvas");
  try {
    for (const edge of [2048, 1600, 1200, 900]) {
      const scale = Math.min(1, edge / Math.max(img.width, img.height));
      cv.width = Math.max(1, Math.round(img.width * scale));
      cv.height = Math.max(1, Math.round(img.height * scale));
      const ctx = cv.getContext("2d", { alpha: false });
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.drawImage(img, 0, 0, cv.width, cv.height);
      for (const quality of [0.92, 0.85, 0.76, 0.65]) {
        const blob = await new Promise((done) =>
          cv.toBlob(done, "image/jpeg", quality),
        );
        if (
          blob &&
          blob.type === "image/jpeg" &&
          blob.size > 0 &&
          blob.size < limit
        )
          return blob;
      }
    }
    throw Error("Couldn’t fit this image under 1.2 MB.");
  } finally {
    img.close?.();
    cv.width = cv.height = 0;
  }
}

export function missedDays({ start, today, available }, items) {
  const saved = new Set(items.map((item) => item.day));
  const end = stamp(start, available) === today ? available - 1 : available;
  return Array.from({ length: end }, (_, i) => end - i).filter(
    (n) => !saved.has(n),
  );
}
export const openingDay = ({ user, photos }) =>
  photos.length ? user.available : 1;
