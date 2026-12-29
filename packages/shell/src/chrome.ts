interface ShellChromeState {
  url: string;
  title: string;
  canGoBack: boolean;
  canGoForward: boolean;
  serverOk: boolean;
}

interface TsumugiShellApi {
  navigate(input: string): Promise<boolean>;
  back(): Promise<void>;
  forward(): Promise<void>;
  reload(): Promise<void>;
  state(): Promise<ShellChromeState>;
  onState(listener: (state: ShellChromeState) => void): void;
}

const api = (window as unknown as Window & { tsumugiShell: TsumugiShellApi }).tsumugiShell;
const addressNode = document.querySelector("#address");
const formNode = document.querySelector("#nav-form");
const backNode = document.querySelector("#back");
const forwardNode = document.querySelector("#forward");
const reloadNode = document.querySelector("#reload");
const statusNode = document.querySelector("#status");

if (
  !(addressNode instanceof HTMLInputElement) ||
  !(formNode instanceof HTMLFormElement) ||
  !(backNode instanceof HTMLButtonElement) ||
  !(forwardNode instanceof HTMLButtonElement) ||
  !(reloadNode instanceof HTMLButtonElement) ||
  !(statusNode instanceof HTMLElement)
) {
  throw new Error("shell chrome markup is missing");
}

const address = addressNode;
const form = formNode;
const back = backNode;
const forward = forwardNode;
const reload = reloadNode;
const status = statusNode;

function render(state: ShellChromeState): void {
  if (document.activeElement !== address) {
    address.value = state.url === "about:blank" ? "" : state.url;
  }
  back.disabled = !state.canGoBack;
  forward.disabled = !state.canGoForward;
  status.textContent = state.serverOk ? "ローカルサーバー接続中" : "サーバー未接続";
  document.title = state.title || "tsumugi";
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  void api.navigate(address.value);
});

back.addEventListener("click", () => {
  void api.back();
});
forward.addEventListener("click", () => {
  void api.forward();
});
reload.addEventListener("click", () => {
  void api.reload();
});

api.onState(render);
void api.state().then(render);
