<script lang="ts">
  import "$lib/style/fonts.css";
  import "../app.css";
  import "$lib/style/queue-kinds.css";
  import { page } from "$app/state";
  import { isMac } from "$lib/platform";
  import { goto } from "$app/navigation";
  import { onMount } from "svelte";
  import { invoke } from "@tauri-apps/api/core";
  import { listen } from "@tauri-apps/api/event";
  import { initDownloadListener } from "$lib/stores/download-listener";
  import { getCounts } from "$lib/stores/download-store.svelte";
  import { getSettings, loadSettings } from "$lib/stores/settings-store.svelte";
  import { queueExternalPrefill, type ExternalUrlEvent } from "$lib/stores/external-url-store.svelte";
  import Toast from "$components/toast/Toast.svelte";
  import LineIcon from "$components/icons/LineIcon.svelte";
  import AppSidebar from "$components/shell/AppSidebar.svelte";
  import AppToolbar from "$components/shell/AppToolbar.svelte";
  import CommandPalette from "$components/shell/CommandPalette.svelte";
  import DropZone from "$components/shell/DropZone.svelte";
  import GlobalDownloadBar from "$components/download/GlobalDownloadBar.svelte";
  import { setCommandPaletteItems } from "$lib/stores/command-palette-store.svelte";
  import {
    refreshUpdateInfo,
    getUpdateInfo,
    isUpdateDismissed,
    dismissUpdate,
    getIsUpdating,
    performUpdate,
  } from "$lib/stores/update-store.svelte";
  import { startClipboardMonitor, stopClipboardMonitor, onClipboardUrl } from "$lib/stores/clipboard-monitor";
  import { readText } from "@tauri-apps/plugin-clipboard-manager";
  import { initChangelog } from "$lib/stores/changelog-store.svelte";
  import { checkAnnouncements } from "$lib/stores/announcement-store.svelte";
  import { needsOnboarding } from "$lib/stores/onboarding-store.svelte";
  import { isYtdlpAvailable, isDepsChecked, refreshYtdlpStatus } from "$lib/stores/dependency-store.svelte";
  import { showToast } from "$lib/stores/toast-store.svelte";
  import { t, locale, isRtlLocale, loadTranslations } from "$lib/i18n";
  import { syncTrayLabels } from "$lib/tray-labels";
  import { get } from "svelte/store";
  import { CORE_NAV_ITEMS, pluginIconForRoute, type NavItem } from "$lib/nav-config";
  import { TOOLS, toolHref } from "$lib/tools/catalog";
  import type { Snippet } from "svelte";
  import type { Component } from "svelte";

  let pluginNavItems = $state<NavItem[]>([]);

  let coreNavItems = $derived(CORE_NAV_ITEMS);

  let allNav = $derived([...coreNavItems, ...pluginNavItems].sort((a, b) => (a.order ?? 50) - (b.order ?? 50)));
  let primaryNav = $derived(allNav.filter((item) => item.group === "primary"));
  let appNav = $derived(allNav.filter((item) => item.group === "app"));
  let pluginNav = $derived(allNav.filter((item) => item.group === "plugins"));

  let ytdlpDismissed = $state(false);
  let ytdlpMissing = $derived(isDepsChecked() && !isYtdlpAvailable());
  let showOnboarding = $derived(needsOnboarding());

  let updateInfo = $derived(getUpdateInfo());
  let updateDismissed = $derived(isUpdateDismissed());
  let isUpdating = $derived(getIsUpdating());

  let counts = $derived(getCounts());
  let badgeLabel = $derived(counts.badge > 99 ? "99+" : String(counts.badge));
  let settings = $derived(getSettings());

  let isFlushRoute = $derived(
    page.url.pathname === "/" ||
    page.url.pathname.startsWith("/downloads") ||
    page.url.pathname.startsWith("/settings"),
  );

  let OnboardingWizard = $state<any>(null);
  let ChangelogDialog = $state<any>(null);
  let ConfirmCloseDialog = $state<any>(null);
  let ShortcutsDialog = $state<any>(null);
  let LegalDialog = $state<any>(null);
  let RecoveryDialog = $state<any>(null);
  let AnnouncementDialog = $state<any>(null);

  function handleExternalUrlEvent(event: Omit<ExternalUrlEvent, "id">) {
    if (event.action === "prefill") {
      queueExternalPrefill(event);
      showToast("info", $t("toast.external_url_ready"));
      if (page.url.pathname !== "/") {
        goto("/");
      }
      return;
    }

    if (event.action === "queued") {
      showToast("success", $t("toast.external_url_queued"));
    }
  }

  function reloadPluginNav() {
    invoke<{ id: string; enabled: boolean; nav: { route: string; label: Record<string, string>; icon_svg: string | null; group: string; order: number }[] }[]>("list_plugins")
      .then((plugins) => {
        const items: NavItem[] = [];
        for (const p of plugins) {
          if (!p.enabled) continue;
          for (const n of p.nav) {
            const icon = pluginIconForRoute(n.route);
            items.push({
              href: n.route,
              label: n.label[get(locale)] || n.label["en"] || p.id,
              icon,
              iconSvg: icon === "plugin" ? n.icon_svg || undefined : undefined,
              group: "plugins",
              pluginId: p.id,
              order: n.order,
            });
          }
        }
        pluginNavItems = items;
        buildCommandPaletteItems();
      })
      .catch(() => {});
  }

  onMount(() => {
    initDownloadListener();
    // If `get_settings` failed while the shell was booting, Settings spins forever.
    // Retry a few times instead of leaving the app half-configured until the next restart.
    if (!getSettings()) {
      let attempts = 0;
      const retry = () => {
        if (getSettings() || attempts >= 5) return;
        attempts += 1;
        loadSettings()
          .then(async (s) => {
            reloadPluginNav();
            const target = s?.appearance?.language;
            if (target && target !== get(locale)) {
              try {
                await loadTranslations(target, page.url.pathname);
                locale.set(target);
                await syncTrayLabels();
              } catch {}
            }
          })
          .catch(() => setTimeout(retry, 1000 * attempts));
      };
      setTimeout(retry, 500);
    }

    import("$components/onboarding/OnboardingWizard.svelte").then((m) => {
      OnboardingWizard = m.default;
    });
    import("$components/dialog/ChangelogDialog.svelte").then((m) => {
      ChangelogDialog = m.default;
    });
    import("$components/dialog/ConfirmCloseDialog.svelte").then((m) => {
      ConfirmCloseDialog = m.default;
    });
    import("$components/dialog/ShortcutsDialog.svelte").then((m) => {
      ShortcutsDialog = m.default;
    });
    import("$components/dialog/LegalDialog.svelte").then((m) => {
      LegalDialog = m.default;
    });
    import("$components/dialog/RecoveryDialog.svelte").then((m) => {
      RecoveryDialog = m.default;
    });
    import("$components/dialog/AnnouncementDialog.svelte").then((m) => {
      AnnouncementDialog = m.default;
    });

    refreshYtdlpStatus();
    if (import.meta.env.VITE_LFN_WEB !== "1") {
      refreshUpdateInfo();
      setTimeout(() => {
        void checkAnnouncements();
      }, 2000);
    }
    initChangelog();
    reloadPluginNav();

    let unlistenExternalUrl: (() => void) | null = null;
    let unlistenPlugins: (() => void) | null = null;

    listen<Omit<ExternalUrlEvent, "id">>("external-url-event", (event) => {
      handleExternalUrlEvent(event.payload);
    }).then((un) => {
      unlistenExternalUrl = un;
    });

    listen("plugins-changed", () => {
      reloadPluginNav();
    }).then((un) => {
      unlistenPlugins = un;
    });

    return () => {
      if (unlistenExternalUrl) unlistenExternalUrl();
      if (unlistenPlugins) unlistenPlugins();
    };
  });

  function buildCommandPaletteItems() {
    setCommandPaletteItems([
      {
        id: "nav-home",
        icon: "home",
        label: get(t)("nav.home"),
        group: get(t)("command_palette.group_nav"),
        keywords: "index main prefill",
        action: () => goto("/"),
      },
      {
        id: "nav-downloads",
        icon: "downloads",
        label: get(t)("nav.downloads"),
        group: get(t)("command_palette.group_nav"),
        keywords: "queue active history",
        action: () => goto("/downloads"),
      },
      {
        id: "nav-settings",
        icon: "settings",
        label: get(t)("nav.settings"),
        group: get(t)("command_palette.group_nav"),
        keywords: "preferences options config",
        action: () => goto("/settings"),
      },
      {
        id: "nav-tools",
        icon: "tools",
        label: get(t)("nav.tools"),
        group: get(t)("command_palette.group_nav"),
        keywords: "ferramentas tools utilities apps",
        action: () => goto("/tools"),
      },
      // Cada ferramenta do catálogo entra na paleta com as mesmas
      // palavras-chave da busca do hub, então ⌘K acha "instagram" também.
      ...TOOLS.map((tool) => ({
        id: `tool-${tool.id}`,
        icon: "tools" as const,
        label: get(t)(`tools.catalog.${tool.id}.name`),
        // Many tools share a name, so the row also says which site they belong to.
        detail: get(t)(`tools.categories.${tool.category}.name`),
        group: get(t)("tools.hub.title"),
        keywords: [...tool.keywords, get(t)(`tools.categories.${tool.category}.name`)].join(" "),
        action: () => goto(toolHref(tool)),
      })),
      {
        id: "nav-marketplace",
        icon: "marketplace",
        label: get(t)("nav.marketplace"),
        group: get(t)("command_palette.group_nav"),
        keywords: "plugins extensions store",
        action: () => goto("/marketplace"),
      },
      {
        id: "nav-about",
        icon: "about",
        label: get(t)("nav.about"),
        group: get(t)("command_palette.group_nav"),
        keywords: "info version changelog project",
        action: () => goto("/about"),
      },
      // The three former "action" entries ran the same goto() as the
      // navigation entries above them, so the palette listed Downloads and
      // Settings twice and Home three times. Only the paste action does
      // something navigation cannot — `command_palette.action_paste` was
      // already translated in every locale, just never wired up.
      {
        id: "action-paste",
        icon: "link",
        label: get(t)("command_palette.action_paste"),
        group: get(t)("command_palette.group_action"),
        keywords: "url link add download clipboard prefill",
        action: async () => {
          const text = (await readText().catch(() => null))?.trim();
          if (!text) {
            showToast("info", get(t)("toast.clipboard_empty") as string);
            return;
          }
          queueExternalPrefill({ action: "prefill", url: text, source: "clipboard" });
          goto("/");
        },
      },
    ]);
  }

  $effect(() => {
    if (settings?.download.clipboard_detection) {
      onClipboardUrl((clipboardUrl) => {
        queueExternalPrefill({ action: "prefill", url: clipboardUrl, source: "clipboard" });
        showToast("info", $t("toast.clipboard_url_detected") as string);
        if (page.url.pathname !== "/") {
          goto("/");
        }
      });
      startClipboardMonitor();
    } else {
      onClipboardUrl(null);
      stopClipboardMonitor();
    }
    return () => {
      onClipboardUrl(null);
      stopClipboardMonitor();
    };
  });

  $effect(() => {
    document.documentElement.setAttribute("data-shell", "mac");
    // O shell é o mesmo em todas as plataformas, mas os controles de janela
    // não: o macOS põe fechar/minimizar à esquerda (sobre a sidebar, titlebar
    // overlay), Windows e Linux à direita. Sem data-platform o app reservava
    // espaço morto e encostava a busca no botão de fechar.
    document.documentElement.setAttribute("data-platform", isMac() ? "macos" : "other");
    document.documentElement.setAttribute("dir", isRtlLocale($locale) ? "rtl" : "ltr");
    document.documentElement.setAttribute("lang", $locale || "en");
    buildCommandPaletteItems();
  });

  $effect(() => {
    const targetLang = settings?.appearance?.language;
    if (targetLang && targetLang !== $locale) {
      void (async () => {
        try {
          await loadTranslations(targetLang, page.url.pathname);
          locale.set(targetLang);
          await syncTrayLabels();
        } catch (e) {
          console.warn(`[i18n] could not sync locale to "${targetLang}":`, e);
        }
      })();
    }
  });

  let { children }: { children: Snippet } = $props();

  const VACUUM_LAST_RUN_KEY = "libreget.library.auto_vacuum.last_run";

  async function checkAutoVacuum() {
    try {
      const now = Date.now();
      const lastRunStr = localStorage.getItem(VACUUM_LAST_RUN_KEY);
      const lastRun = lastRunStr ? parseInt(lastRunStr, 10) : 0;

      if (now - lastRun > 7 * 24 * 60 * 60 * 1000) {
        await invoke("db_vacuum");
        localStorage.setItem(VACUUM_LAST_RUN_KEY, String(now));
      }
    } catch {}
  }

  const SIDEBAR_KEY = "libreget.sidebar.collapsed";
  let sidebarCollapsed = $state(
    typeof localStorage === "undefined"
      ? false
      : localStorage.getItem(SIDEBAR_KEY) === "1",
  );

  $effect(() => {
    document.documentElement.setAttribute("data-sidebar", sidebarCollapsed ? "collapsed" : "expanded");
  });

  function toggleSidebar() {
    sidebarCollapsed = !sidebarCollapsed;
    try {
      localStorage.setItem(SIDEBAR_KEY, sidebarCollapsed ? "1" : "0");
    } catch {}
  }

  function onSidebarShortcut(e: KeyboardEvent) {
    if (e.key.toLowerCase() !== "s" || e.altKey) return;
    if ((e.ctrlKey || e.metaKey) && e.shiftKey) {
      e.preventDefault();
      toggleSidebar();
    }
  }

  onMount(() => {
    if (import.meta.env.VITE_LFN_WEB !== "1") void checkAutoVacuum();
  });
</script>

<svelte:window onkeydown={onSidebarShortcut} />

<div class="shell" class:shell--home={page.url.pathname === "/"} data-reduce-motion={settings?.accessibility?.reduce_motion} data-reduce-transparency={settings?.accessibility?.reduce_transparency}>
  <AppSidebar
    {primaryNav}
    {appNav}
    {pluginNav}
    {badgeLabel}
    badgeCount={counts.badge}
    collapsed={sidebarCollapsed}
    onToggleCollapsed={toggleSidebar}
  />

  <div class="shell-body">
    <AppToolbar />

    {#if updateInfo.available && !updateDismissed}
      <div class="shell-banner" role="alert">
        <span class="shell-banner-text">
          {#if isUpdating}
            {$t("settings.update_downloading")}
          {:else}
            {$t("settings.update_available", { version: updateInfo.version })}
          {/if}
        </span>
        <div class="shell-banner-actions">
          <button
            type="button"
            class="btn btn-primary"
            onclick={performUpdate}
            disabled={isUpdating}
          >
            {#if isUpdating}
              <span class="spinner"></span>
            {:else}
              {$t("settings.update_button")}
            {/if}
          </button>
          <button
            type="button"
            class="btn btn-icon"
            onclick={dismissUpdate}
            aria-label={$t("ytdlp_missing_banner.dismiss") as string}
          >
            <LineIcon name="close" size={16} />
          </button>
        </div>
      </div>
    {/if}

    {#if ytdlpMissing && !ytdlpDismissed}
      <div class="shell-banner" role="alert">
        <span class="shell-banner-text">
          {$t("ytdlp_missing_banner.text")}
        </span>
        <div class="shell-banner-actions">
          <a href="/settings#dependencies" class="btn btn-primary">
            {$t("ytdlp_missing_banner.open_settings")}
          </a>
          <button
            type="button"
            class="btn btn-icon"
            onclick={() => (ytdlpDismissed = true)}
            aria-label={$t("ytdlp_missing_banner.dismiss") as string}
          >
            <LineIcon name="close" size={16} />
          </button>
        </div>
      </div>
    {/if}

    <main id="main-content" class="content">
      <div class="mac-pane" class:mac-pane--flush={isFlushRoute}>
        <div class="mac-pane-scroll core-shell" class:core-shell--flush={isFlushRoute}>
          {@render children()}
        </div>
      </div>
      <GlobalDownloadBar />
    </main>
  </div>
</div>

<Toast />
<CommandPalette />
<DropZone />

{#if showOnboarding && OnboardingWizard}
  <OnboardingWizard />
{/if}

{#if ChangelogDialog}
  <ChangelogDialog />
{/if}

{#if ConfirmCloseDialog}
  <ConfirmCloseDialog />
{/if}

{#if ShortcutsDialog}
  <ShortcutsDialog />
{/if}

{#if LegalDialog}
  <LegalDialog />
{/if}

{#if RecoveryDialog}
  <RecoveryDialog />
{/if}

{#if AnnouncementDialog}
  <AnnouncementDialog />
{/if}

<style>
  .shell {
    display: flex;
    width: 100vw;
    height: 100vh;
    overflow: hidden;
    background: var(--bg);
    color: var(--text);
  }

  .shell-body {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
    height: 100vh;
    overflow: hidden;
  }

  .content {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  .core-shell {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
    width: 100%;
    margin: 0;
    overflow-y: auto;
    overscroll-behavior-y: contain;
    transform: translateZ(0);
    will-change: scroll-position;
  }

  .core-shell--flush {
    padding: 0;
    overflow: hidden;
  }

  /* Home is printed straight on the paper; every other page is a sheet on it. */
  .shell--home {
    --sheet: var(--bg);
  }

  .shell-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    padding: var(--space-2) var(--space-3) var(--space-2) var(--space-5);
    background: var(--surface-hi);
    color: var(--text);
    border-bottom: var(--hairline) solid var(--separator);
    font-size: var(--text-base);
  }

  .shell-banner-text {
    flex: 1;
    font-weight: 500;
  }

  .shell-banner-actions {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  @media (max-width: 620px) {
    .shell {
      flex-direction: column;
    }

    .shell-body {
      height: auto;
      min-height: 0;
    }
  }
</style>
