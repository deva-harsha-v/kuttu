export function getCloudinaryThumbnailUrl(
  publicId: string,
  size = 160
): string {
  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  if (!cloudName || !publicId) return "";
  return `https://res.cloudinary.com/${cloudName}/image/upload/c_fill,w_${size},h_${size},q_auto,f_auto/${publicId}`;
}

export function getCloudinaryFullUrl(publicId: string): string {
  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  if (!cloudName || !publicId) return "";
  return `https://res.cloudinary.com/${cloudName}/image/upload/q_auto,f_auto,w_1200,c_limit/${publicId}`;
}

export interface SignedUploadPayload {
  timestamp: number;
  folder: string;
  signature: string;
  apiKey: string;
  cloudName: string;
}

export async function uploadCompressedBlobToCloudinary(
  blob: Blob
): Promise<string> {
  const signRes = await fetch("/api/sign-upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });

  if (!signRes.ok) {
    const errText = await signRes.text();
    throw new Error(`Sign upload failed (${signRes.status}): ${errText}`);
  }

  const { timestamp, folder, signature, apiKey, cloudName } =
    (await signRes.json()) as SignedUploadPayload;

  const uploadBlob =
    blob instanceof Blob
      ? blob
      : new Blob(
          [
            typeof (blob as Blob).arrayBuffer === "function"
              ? await (blob as Blob).arrayBuffer()
              : new Uint8Array(),
          ],
          { type: (blob as Blob).type || "image/webp" }
        );

  const formData = new FormData();
  formData.append("file", uploadBlob, "fabric.webp");
  formData.append("api_key", apiKey);
  formData.append("timestamp", String(timestamp));
  formData.append("signature", signature);
  formData.append("folder", folder);

  const uploadRes = await fetch(
    `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
    {
      method: "POST",
      body: formData,
    }
  );

  if (!uploadRes.ok) {
    const errText = await uploadRes.text();
    throw new Error(`Cloudinary upload failed (${uploadRes.status}): ${errText}`);
  }

  const data = (await uploadRes.json()) as { public_id: string };
  return data.public_id;
}
