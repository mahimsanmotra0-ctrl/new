import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DAW_TUTORIAL_CHAPTERS,
  DAW_TUTORIAL_SLIDES,
  STUDIO_INSPIRATION_QUOTES,
} from './dawTutorialSlides';

test('DAW tutorial flashcards provide >30 slides covering all chapters with valid SVG callouts and studio quotes', () => {
  assert.ok(STUDIO_INSPIRATION_QUOTES.length >= 8);
  assert.ok(DAW_TUTORIAL_SLIDES.length >= 31, `Expected >30 slides, got ${DAW_TUTORIAL_SLIDES.length}`);

  const ids = new Set(DAW_TUTORIAL_SLIDES.map((s) => s.id));
  assert.equal(ids.size, DAW_TUTORIAL_SLIDES.length, 'Slide IDs must be unique');

  const chapterSet = new Set(DAW_TUTORIAL_CHAPTERS.map((c) => c.number));
  for (const slide of DAW_TUTORIAL_SLIDES) {
    assert.ok(chapterSet.has(slide.chapterNumber), `Invalid chapter on ${slide.id}`);
    assert.ok(slide.title.trim().length > 0);
    assert.ok(slide.whatItDoes.trim().length > 20);
    assert.ok(slide.howToUse.trim().length > 20);
    assert.ok(slide.proTip.trim().length > 15);
    assert.ok(slide.callouts.length >= 2, `Slide ${slide.id} should have pointing arrow callouts`);
    for (const c of slide.callouts) {
      assert.ok(c.targetX >= 0 && c.targetX <= 560);
      assert.ok(c.targetY >= 0 && c.targetY <= 300);
      assert.ok(c.label.trim().length > 0);
    }
  }
});
