import { z } from 'zod';
import { HttpError } from './http-error';

/** Far above any real diagram (200 boxes), far below what would hurt to parse. */
export const MAX_BODY_BYTES = 512 * 1024;

const tooLarge = () => new HttpError(413, 'That request is too large.');

/** Read and validate a JSON body, giving up as soon as it grows past the limit. */
export async function readBody<T extends z.ZodType>(
  request: Request,
  schema: T,
): Promise<z.output<T>> {
  // Another site cannot send this content type without a preflight, which gets no permission.
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    throw new HttpError(415, 'Send JSON.');
  }
  if (Number(request.headers.get('content-length')) > MAX_BODY_BYTES) throw tooLarge();

  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_BODY_BYTES) throw tooLarge();
    chunks.push(chunk);
  }
  let data: unknown;
  try {
    data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'The body is not valid JSON.');
  }
  const result = schema.safeParse(data);
  if (!result.success) throw new HttpError(400, z.prettifyError(result.error));
  return result.data;
}

/** Run a handler and turn what it returns or throws into a JSON response. */
export async function respond(run: () => Promise<unknown>, status = 200): Promise<Response> {
  try {
    return Response.json(await run(), { status, headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    if (error instanceof HttpError) {
      return Response.json(
        { message: error.message },
        { status: error.status, headers: error.headers },
      );
    }
    // Details stay in the server log; headers and bodies are never logged.
    console.error(error);
    return Response.json({ message: 'Something went wrong on the server.' }, { status: 500 });
  }
}

export const bearer = (request: Request) =>
  request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
