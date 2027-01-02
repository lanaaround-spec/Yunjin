import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";

const r2 = new S3Client({
  region: "auto",
  endpoint: process.env.R2_ENDPOINT,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID!,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
  },
});

const BUCKET = process.env.R2_BUCKET_NAME!;
const PUBLIC_URL = process.env.R2_PUBLIC_URL!;

/**
 * Uploads a buffer to R2 and returns the public URL
 */
export async function uploadToR2(
  buffer: Buffer,
  fileName: string,
  contentType = "image/png"
): Promise<string> {
  await r2.send(
    new PutObjectCommand({
      Bucket: BUCKET,
      Key: fileName,
      Body: buffer,
      ContentType: contentType,
    })
  );

return `${PUBLIC_URL.replace(/\/+$/, "")}/${fileName.replace(/^\/+/, "")}`;
}
