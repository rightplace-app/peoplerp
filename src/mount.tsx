import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Provider } from "jotai";
import { ConfirmProvider, ToastProvider } from "@rightplace/ui";
import { flushAppletUiState, type AppletCtx } from "@rightplace/applet-sdk/v2";
import { AppletCtxProvider } from "@rightplace/applet-host-compat/compat/appletCtx";
import PeoplePage from "./pages/PeoplePage.js";
import PeopleSettingsPage from "./components/PeopleSettingsPage.js";

export interface MountReturn {
  unmount: () => void | Promise<void>;
}

interface MountCtxLike extends AppletCtx {
  tabPath?: string;
}

export function mount(container: HTMLElement, ctx: MountCtxLike): MountReturn {
  // The host owns the generic settings shell; People supplies its Settings body.
  if (ctx.tabPath === "agent" || ctx.tabPath === "automate") {
    return { unmount: () => {} };
  }

  const section = ctx.tabPath === "sync" || ctx.tabPath === "roles-tags" ? ctx.tabPath : undefined;
  const content = ctx.tabPath === "settings" || section
    ? createElement(PeopleSettingsPage, { section })
    : createElement(PeoplePage);
  const root: Root = createRoot(container);
  root.render(createElement(
    Provider,
    null,
    createElement(
      ConfirmProvider,
      null,
      createElement(
        ToastProvider,
        null,
        createElement(
          AppletCtxProvider,
          { value: ctx, children: content },
        ),
      ),
    ),
  ));

  return {
    unmount: async () => {
      root.unmount();
      await flushAppletUiState(ctx);
    },
  };
}
