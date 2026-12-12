export type ApiErrorBody = { status: "error"; message: string };

export type ApiSuccessBody<T extends object> = { status: "success" } & T;
