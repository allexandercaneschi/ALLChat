import { computed, ref } from 'vue';
import { useMapGetter } from 'dashboard/composables/store';
import { useUISettings } from 'dashboard/composables/useUISettings';

export const MIN_PANEL_WIDTH = 320;
export const MAX_PANEL_WIDTH = 900;
const KEY_STEP = 20;

const clampWidth = width =>
  Math.round(Math.min(MAX_PANEL_WIDTH, Math.max(MIN_PANEL_WIDTH, width)));

// Width of a right-hand panel that the agent drags by its inner edge. It is saved in the agent's
// UI settings, so it is the same after a reload or on another computer. `width` is null while the
// agent never changed it, so the panel keeps its default.
export function usePanelResize(panel, settingKey) {
  const { uiSettings, updateUISettings } = useUISettings();
  const isRTL = useMapGetter('accounts/isRTL');

  const dragWidth = ref(null);
  const isResizing = ref(false);
  let start = null;

  const width = computed(
    () => dragWidth.value ?? uiSettings.value[settingKey] ?? null
  );

  // The panel is on the right (left in RTL), so moving its edge towards the page makes it wider.
  const growth = deltaX => (isRTL.value ? deltaX : -deltaX);

  const save = value => updateUISettings({ [settingKey]: value });

  const onPointerDown = event => {
    if (event.button !== 0) return;
    start = { x: event.clientX, width: panel.value.offsetWidth };
    isResizing.value = true;
    // The handle keeps receiving the pointer even when it moves away from it.
    event.currentTarget.setPointerCapture?.(event.pointerId);
    // Keeps the drag from selecting the text of the page.
    event.preventDefault();
  };

  const onPointerMove = event => {
    if (!start) return;
    dragWidth.value = clampWidth(start.width + growth(event.clientX - start.x));
  };

  const onPointerUp = () => {
    if (!start) return;
    start = null;
    isResizing.value = false;
    if (dragWidth.value === null) return;
    save(dragWidth.value);
    dragWidth.value = null;
  };

  const onKeydown = event => {
    const deltaX = { ArrowLeft: -KEY_STEP, ArrowRight: KEY_STEP }[event.key];
    if (!deltaX) return;
    event.preventDefault();
    save(clampWidth(panel.value.offsetWidth + growth(deltaX)));
  };

  const reset = () => save(null);

  return {
    width,
    isResizing,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onKeydown,
    reset,
  };
}
