import { ref } from 'vue';
import {
  MAX_PANEL_WIDTH,
  MIN_PANEL_WIDTH,
  usePanelResize,
} from '../usePanelResize';

const uiSettings = ref({});
const isRTL = ref(false);
const updateUISettings = vi.fn(changes => {
  uiSettings.value = { ...uiSettings.value, ...changes };
});

vi.mock('dashboard/composables/useUISettings', () => ({
  useUISettings: () => ({ uiSettings, updateUISettings }),
}));
vi.mock('dashboard/composables/store', () => ({
  useMapGetter: () => isRTL,
}));

const create = (offsetWidth = 360) =>
  usePanelResize(ref({ offsetWidth }), 'internal_chat_width');

const pointer = (clientX, extra = {}) => ({
  button: 0,
  clientX,
  pointerId: 1,
  currentTarget: { setPointerCapture: vi.fn() },
  preventDefault: vi.fn(),
  ...extra,
});

const drag = (resize, from, to) => {
  resize.onPointerDown(pointer(from));
  resize.onPointerMove(pointer(to));
  resize.onPointerUp();
};

describe('usePanelResize', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    uiSettings.value = {};
    isRTL.value = false;
  });

  it('has no width until the agent changes it', () => {
    expect(create().width.value).toBeNull();
  });

  it('widens the panel when its edge is dragged into the page, and saves once', () => {
    const resize = create();

    resize.onPointerDown(pointer(1000));
    resize.onPointerMove(pointer(900));
    expect(resize.width.value).toBe(460);
    expect(updateUISettings).not.toHaveBeenCalled();

    resize.onPointerUp();
    expect(updateUISettings).toHaveBeenCalledTimes(1);
    expect(updateUISettings).toHaveBeenCalledWith({ internal_chat_width: 460 });
    expect(resize.width.value).toBe(460);
    expect(resize.isResizing.value).toBe(false);
  });

  it('follows the other direction in right-to-left', () => {
    isRTL.value = true;
    const resize = create();

    drag(resize, 100, 200);

    expect(resize.width.value).toBe(460);
  });

  it('stays within the limits', () => {
    const resize = create();

    drag(resize, 1000, -5000);
    expect(resize.width.value).toBe(MAX_PANEL_WIDTH);

    drag(resize, 1000, 5000);
    expect(resize.width.value).toBe(MIN_PANEL_WIDTH);
  });

  it('saves nothing on a click, a move without a drag or another mouse button', () => {
    const resize = create();

    resize.onPointerDown(pointer(1000));
    resize.onPointerUp();
    resize.onPointerMove(pointer(500));
    resize.onPointerDown(pointer(1000, { button: 2 }));
    resize.onPointerMove(pointer(500));
    resize.onPointerUp();

    expect(updateUISettings).not.toHaveBeenCalled();
  });

  it('can be resized with the arrow keys and restored', () => {
    const resize = create();

    resize.onKeydown({ key: 'ArrowLeft', preventDefault: vi.fn() });
    expect(resize.width.value).toBe(380);

    resize.reset();
    expect(resize.width.value).toBeNull();
  });
});
