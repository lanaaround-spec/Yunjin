const R2_PUBLIC_URL =
  "https://pub-8c5cbdb7af934dd39d29c67a3abd0924.r2.dev";

export function resolveCardImageUrl(imageUrl: string): string {
  if (!imageUrl) return "";

  if (/^https?:\/\//i.test(imageUrl)) {
    return imageUrl;
  }

  return `${R2_PUBLIC_URL}/${imageUrl.replace(/^\/+/, "")}`;
}
