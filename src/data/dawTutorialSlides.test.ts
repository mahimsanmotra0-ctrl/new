import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DAW_TUTORIAL_CHAPTERS,
  DAW_TUTORIAL_SLIDES,
  FIRST_SONG_GUIDE_CHAPTERS,
  FIRST_SONG_GUIDE_SLIDES,
  STUDIO_INSPIRATION_QUOTES,
} from './dawTutorialSlides';

test('DAW tutorial flashcards provide >30 detailed cards with stepByStep, tryItCheck, and valid SVG callouts', () => {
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
    assert.ok(Array.isArray(slide.stepByStep) && slide.stepByStep.length >= 3, `Expected >=3 detailed steps on ${slide.id}`);
    for (const step of slide.stepByStep) {
      assert.ok(step.trim().length > 10, `Step too short on ${slide.id}`);
    }
    assert.ok(slide.tryItCheck.trim().length > 15, `Expected tryItCheck on ${slide.id}`);
    assert.ok(slide.callouts.length >= 2, `Slide ${slide.id} should have pointing arrow callouts`);
    for (const c of slide.callouts) {
      assert.ok(c.targetX >= 0 && c.targetX <= 560);
      assert.ok(c.targetY >= 0 && c.targetY <= 300);
      assert.ok(c.label.trim().length > 0);
    }
  }
});

test('1st Song Guide provides a complete Drum Rack + Piano Keys starter song walkthrough', () => {
  assert.ok(FIRST_SONG_GUIDE_SLIDES.length >= 8, `Expected >=8 first-song slides, got ${FIRST_SONG_GUIDE_SLIDES.length}`);
  assert.equal(FIRST_SONG_GUIDE_CHAPTERS.length, 3);

  const ids = new Set(FIRST_SONG_GUIDE_SLIDES.map((s) => s.id));
  assert.equal(ids.size, FIRST_SONG_GUIDE_SLIDES.length, 'First song slide IDs must be unique');

  const chapterSet = new Set(FIRST_SONG_GUIDE_CHAPTERS.map((c) => c.number));
  for (const slide of FIRST_SONG_GUIDE_SLIDES) {
    assert.ok(chapterSet.has(slide.chapterNumber), `Invalid first-song chapter on ${slide.id}`);
    assert.ok(slide.stepByStep.length >= 3, `Expected >=3 steps on ${slide.id}`);
    assert.ok(slide.tryItCheck.trim().length > 15);
    assert.ok(slide.callouts.length >= 1);
  }

  const combinedText = FIRST_SONG_GUIDE_SLIDES.map(
    (s) => `${s.title} ${s.whatItDoes} ${s.howToUse} ${s.stepByStep.join(' ')}`
  ).join(' ');
  assert.match(combinedText, /Drum Rack|Drum Lanes/i);
  assert.match(combinedText, /Piano/i);
  assert.match(combinedText, /Am\s*[–-]\s*F\s*[–-]\s*C\s*[–-]\s*G/);
  assert.match(combinedText, /Reverse/i);
});

