export class RequestBodyTooLargeError extends Error {}

/** Limits bytes read before a JSON or multipart parser can buffer the body. */
export function boundedRequestBody(request: Request, maxBytes: number): Response {
  if (Number(request.headers.get("content-length")) > maxBytes) {
    throw new RequestBodyTooLargeError();
  }

  let bytesRead = 0;
  const body = request.body?.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        bytesRead += chunk.byteLength;
        if (bytesRead > maxBytes) throw new RequestBodyTooLargeError();
        controller.enqueue(chunk);
      },
    })
  );
  return new Response(body, {
    headers: { "content-type": request.headers.get("content-type") ?? "" },
  });
}
