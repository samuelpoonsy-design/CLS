/* 時空掌舵人 · 學生網址 clshist02。頁面由本網址的靜態檔案提供；課堂後端只有一份，在 clshist03，這裏原樣轉交。 */
export default {
  fetch(request, env) {
    if (!new URL(request.url).pathname.startsWith('/api/')) return new Response('Not found', { status: 404 });
    return env.API.fetch(request);
  },
};
