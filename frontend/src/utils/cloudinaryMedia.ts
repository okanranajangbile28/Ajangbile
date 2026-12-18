const MAX_CLOUDINARY_URL_LENGTH = 4096;

const approvedPrivateDownloadParameters = new Set([
  "api_key",
  "attachment",
  "expires_at",
  "format",
  "public_id",
  "signature",
  "timestamp",
  "type",
]);

export const trustedCloudinaryMediaUrl = (
  value: unknown,
): string | undefined => {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_CLOUDINARY_URL_LENGTH
  ) {
    return undefined;
  }

  try {
    const url = new URL(value);

    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port
    ) {
      return undefined;
    }

    if (url.hostname === "res.cloudinary.com") {
      return url.href;
    }

    if (
      url.hostname !== "api.cloudinary.com" ||
      !/^\/v1_1\/[A-Za-z0-9_-]+\/image\/download$/.test(url.pathname) ||
      url.searchParams.get("type") !== "authenticated" ||
      !url.searchParams.get("api_key") ||
      !url.searchParams.get("signature") ||
      !url.searchParams.get("public_id") ||
      !/^\d+$/.test(url.searchParams.get("expires_at") || "") ||
      Number(url.searchParams.get("expires_at")) <= Math.floor(Date.now() / 1000)
    ) {
      return undefined;
    }

    for (const key of url.searchParams.keys()) {
      if (!approvedPrivateDownloadParameters.has(key)) {
        return undefined;
      }
    }

    return url.href;
  } catch {
    return undefined;
  }
};
