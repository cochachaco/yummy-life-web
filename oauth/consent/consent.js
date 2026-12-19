// MCP 로그인 동의 페이지(STEP-3M). Supabase Auth가 Claude의 연결 요청을 이 페이지로 보내요.
// Google로 로그인하고, 무엇을 연결하는지 본 뒤 '연결하기'를 눌러야 연결돼요. 주소와 토큰은 로그에 남기지 않아요(PRIV-41).
(() => {
  const byId = (id) => document.getElementById(id);
  const { supabaseUrl, anonKey } = window.YUMMY_CONFIG;
  // 세션은 이 탭에만 둬요. 탭을 닫으면 사라져요.
  const { auth } = window.supabase.createClient(supabaseUrl, anonKey, { auth: { flowType: 'pkce', storage: window.sessionStorage } });

  // 누구나 이름을 지어 연결을 요청할 수 있어서(동적 등록), 이름이 아니라 돌아가는 주소로 확인해요.
  const TRUSTED = ['claude.ai', 'claude.com'];
  const LOOPBACK = ['localhost', '127.0.0.1'];
  const trusted = ({ protocol, hostname }) => (protocol === 'https:' && TRUSTED.includes(hostname)) || (protocol === 'http:' && LOOPBACK.includes(hostname));

  function show(title, message, buttons = []) {
    byId('title').textContent = title;
    byId('message').textContent = message;
    byId('actions').replaceChildren(
      ...buttons.map(({ label, quiet, run }) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label;
        if (quiet) button.className = 'quiet';
        button.addEventListener('click', async () => {
          byId('actions').querySelectorAll('button').forEach((b) => (b.disabled = true));
          await run().catch(failed);
        });
        return button;
      }),
    );
  }

  function failed() {
    byId('details').hidden = true;
    show('연결하지 못했어요', 'Claude로 돌아가 야미라이프를 다시 연결해 주세요.');
  }

  const unwrap = ({ data, error }) => {
    if (error) throw error;
    return data;
  };

  const params = new URLSearchParams(location.search);
  const id = params.get('authorization_id');
  // Google에서 돌아왔는데 로그인되지 않았어요(취소, 서버 설정 오류). 까닭은 주소의 ?나 # 뒤에 와요.
  const signInFailed = ['error', 'code'].some((key) => params.has(key) || new URLSearchParams(location.hash.slice(1)).has(key));
  // 앞 시도의 오류가 주소에 남지 않게 요청 번호만 붙여 돌아와요.
  const here = `${location.origin}${location.pathname}?${new URLSearchParams({ authorization_id: id ?? '' })}`;
  const signIn = async () => unwrap(await auth.signInWithOAuth({ provider: 'google', options: { redirectTo: here, queryParams: { prompt: 'select_account' } } }));
  const askSignIn = (again = false) => {
    byId('details').hidden = true;
    if (again) return show('로그인하지 못했어요', '다시 해 주세요. 계속 안 되면 야미라이프 개발자에게 알려 주세요.', [{ label: 'Google로 다시 로그인하기', run: signIn }]);
    show('야미라이프에 로그인해 주세요', '앱에서 쓰는 Google 계정으로 로그인해요.', [{ label: 'Google로 계속하기', run: signIn }]);
  };

  async function start() {
    // 다른 사이트가 이 페이지를 겹쳐 놓고 누르게 하지 못하게 해요.
    if (id === null || window.top !== window.self) return failed();
    const { session } = unwrap(await auth.getSession());
    if (session === null) return askSignIn(signInFailed);

    const request = unwrap(await auth.oauth.getAuthorizationDetails(id));
    if (!('authorization_id' in request)) return location.assign(request.redirect_url); // 앞서 동의했어요.

    const back = new URL(request.redirect_uri);
    if (!trusted(back)) return failed();
    byId('account').textContent = session.user.email ?? '';
    byId('client').textContent = request.client.name;
    byId('host').textContent = back.host;
    byId('details').hidden = false;
    const finish = (method) => async () => location.assign(unwrap(await auth.oauth[method](id, { skipBrowserRedirect: true })).redirect_url);
    show('Claude와 연결할까요?', '연결하면 Claude가 내 계정으로 스페이스의 기록을 읽고 쓸 수 있어요. 지금 있는 기능은 냉장고와 살 것을 보고 적는 것이에요. 본 내용은 Claude 대화로 전해져요.', [
      { label: '연결하기', run: finish('approveAuthorization') },
      { label: '연결하지 않기', quiet: true, run: finish('denyAuthorization') },
      {
        label: '다른 계정으로 로그인하기',
        quiet: true,
        run: async () => {
          await auth.signOut({ scope: 'local' });
          askSignIn();
        },
      },
    ]);
  }

  start().catch(failed);
})();
