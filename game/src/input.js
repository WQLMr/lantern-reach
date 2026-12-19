// input.js — keyboard and mouse for Lantern Reach. Keys are tracked as a
// held-set for flight controls plus a pressed-queue for one-shot actions
// (cargo drop, pause, confirm). The mouse steers while held and dragged,
// clicks screen buttons, and the wheel works the throttle. Everything is
// normalised into one plain object the flight model reads each frame.

export function createInput(canvas) {
  const held = new Set();
  const pressedQueue = [];
  const input = {
    held,
    // Flight axes, -1..1, recomputed by pollInput() each frame.
    bankAxis: 0,
    pitchAxis: 0,
    throttleAxis: 0,
    mouseSteering: false,
    mouseBank: 0,
    mousePitch: 0,
    pointer: { x: 0, y: 0, down: false, clicked: null },
    wheelDelta: 0,
    pressed: (code) => {
      const i = pressedQueue.indexOf(code);
      if (i < 0) return false;
      pressedQueue.splice(i, 1);
      return true;
    },
    clearPressed: () => { pressedQueue.length = 0; },
  };

  const GAME_KEYS = new Set([
    'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space',
    'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyR', 'KeyF', 'KeyP', 'KeyM',
    'Enter', 'Escape', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight',
  ]);

  window.addEventListener('keydown', (event) => {
    if (GAME_KEYS.has(event.code)) event.preventDefault();
    if (!event.repeat) pressedQueue.push(event.code);
    held.add(event.code);
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('blur', () => held.clear());

  const toCanvasCoords = (event) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  let dragStart = null;
  canvas.addEventListener('pointerdown', (event) => {
    const p = toCanvasCoords(event);
    input.pointer.x = p.x;
    input.pointer.y = p.y;
    input.pointer.down = true;
    input.pointer.clicked = { x: p.x, y: p.y };
    dragStart = p;
    input.mouseSteering = true;
    canvas.setPointerCapture?.(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    const p = toCanvasCoords(event);
    input.pointer.x = p.x;
    input.pointer.y = p.y;
    if (input.pointer.down && dragStart) {
      // Drag away from the grab point to bank and pitch, like holding a
      // stick: right drag banks right, up drag climbs.
      input.mouseBank = Math.max(-1, Math.min(1, (p.x - dragStart.x) / 180));
      input.mousePitch = Math.max(-1, Math.min(1, (dragStart.y - p.y) / 150));
    }
  });
  const endPointer = () => {
    input.pointer.down = false;
    input.mouseSteering = false;
    input.mouseBank = 0;
    input.mousePitch = 0;
    dragStart = null;
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    input.wheelDelta += Math.sign(event.deltaY);
  }, { passive: false });

  return input;
}

// Fold held keys + mouse into flight axes. Called once per frame.
export function pollInput(input) {
  const h = input.held;
  let bank = 0;
  let pitch = 0;
  let throttle = 0;
  if (h.has('ArrowLeft') || h.has('KeyA')) bank -= 1;
  if (h.has('ArrowRight') || h.has('KeyD')) bank += 1;
  if (h.has('ArrowUp') || h.has('KeyW')) pitch += 1;
  if (h.has('ArrowDown') || h.has('KeyS')) pitch -= 1;
  if (h.has('ShiftLeft') || h.has('ShiftRight') || h.has('KeyR')) throttle += 1;
  if (h.has('ControlLeft') || h.has('ControlRight') || h.has('KeyF')) throttle -= 1;

  if (input.mouseSteering) {
    bank += input.mouseBank;
    pitch += input.mousePitch;
  }
  input.bankAxis = Math.max(-1, Math.min(1, bank));
  input.pitchAxis = Math.max(-1, Math.min(1, pitch));
  input.throttleAxis = throttle;
  if (input.wheelDelta !== 0) {
    input.throttleAxis = input.wheelDelta > 0 ? -1 : 1;
    input.wheelDelta = 0;
  }
  return input;
}

// Consume a canvas click if it lands inside a button rect.
export function takeClick(input, rect) {
  const click = input.pointer.clicked;
  if (!click) return false;
  if (click.x >= rect.x && click.x <= rect.x + rect.w
    && click.y >= rect.y && click.y <= rect.y + rect.h) {
    input.pointer.clicked = null;
    return true;
  }
  return false;
}

export function pointInRect(point, rect) {
  return point.x >= rect.x && point.x <= rect.x + rect.w
    && point.y >= rect.y && point.y <= rect.y + rect.h;
}
