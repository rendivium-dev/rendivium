type Env = { API: { fetch(req: Request): Promise<Response> } };
export const onRequest = (ctx: { request: Request; env: Env }): Promise<Response> => ctx.env.API.fetch(ctx.request);
