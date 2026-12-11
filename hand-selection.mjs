const PALM = [0, 5, 9, 13, 17];

function palm(hand) {
  const center = PALM.reduce((p, i) => ({ x: p.x + hand[i].x / PALM.length, y: p.y + hand[i].y / PALM.length }), { x: 0, y: 0 });
  return { ...center, size: Math.hypot(hand[0].x - hand[9].x, hand[0].y - hand[9].y) };
}

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export class HandSelection {
  constructor() {
    this.state = "waiting";
    this.previous = null;
    this.hands = [];
    this.selected = null;
  }

  update(hands) {
    this.hands = hands;
    this.selected = null;
    if (this.state === "waiting") {
      if (hands.length === 1) this.select(hands[0]);
    } else if (this.state === "tracking") {
      const matches = hands.filter(hand => {
        const p = palm(hand), ratio = p.size / this.previous.size;
        return ratio >= .65 && ratio <= 1.55 &&
          distance(p, this.previous) <= Math.min(.16, Math.max(.06, this.previous.size * 1.25));
      });
      if (matches.length === 1) {
        const match = palm(matches[0]);
        const overlaps = hands.some(hand => hand !== matches[0] &&
          distance(palm(hand), match) < Math.max(palm(hand).size, match.size) * .75);
        if (!overlaps) this.select(matches[0]);
        else this.state = "lost";
      } else this.state = "lost";
    }
    return this.selected;
  }

  select(hand) {
    this.previous = palm(hand);
    this.selected = hand;
    this.state = "tracking";
  }

  selectAt(clientX, clientY, rect, videoWidth, videoHeight) {
    if (!videoWidth || !videoHeight || !rect.width || !rect.height) return false;
    const scale = Math.max(rect.width / videoWidth, rect.height / videoHeight);
    const width = videoWidth * scale, height = videoHeight * scale;
    const left = (rect.width - width) / 2, top = (rect.height - height) / 2;
    const x = clientX - rect.left, y = clientY - rect.top;
    const ranked = this.hands.map(hand => ({
      hand,
      distance: Math.min(...hand.map(p => Math.hypot(rect.width - (left + p.x * width) - x, top + p.y * height - y)))
    })).sort((a, b) => a.distance - b.distance);
    if (!ranked.length || ranked[0].distance > 40 ||
        (ranked[1] && ranked[1].distance - ranked[0].distance < 8)) return false;
    this.select(ranked[0].hand);
    return true;
  }
}
