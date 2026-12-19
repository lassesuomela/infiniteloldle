// Only the inferred types are used, so zod stays out of the bundle. Keep in step with backend/schemas.
import { z } from "zod";

export const guessBody = z.object({ guess: z.string() });

export const changeNicknameBody = z.object({ nickname: z.string() });
