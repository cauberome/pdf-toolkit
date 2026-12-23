# ID Photo: Formal Outfits

## Why

The owner wants to add a suit ("vest": jacket, shirt and tie) to a portrait for CVs, school cards, and work cards. It is not for passports.

This replaces one line of `2026-12-24-id-photo-design.md`, which ruled out changing clothes. That still holds for every document except **General photo**.

## Approaches

| Approach | For | Against |
|---|---|---|
| **Ready-made outfits placed on the photo (chosen by the owner)** | Quick, private, and leaves the face alone | Needs good pictures; the person must face the camera |
| AI that redraws the clothes | Could look more natural | Too large for a phone, or it would need an online service, which breaks "never uploaded" |
| Clothing tips only | Simplest | Does not give a suit |

## Where it is offered

- **General photo only.** It is not shown for any passport or ID card, and the engine refuses it there. Taiwan bans composites. No official rule was found that allows it for Vietnam or Europe.
- Changing from General to another document removes the outfit and says: "Outfits are only for General photos, so yours was removed."
- Under the choices: "For CVs, school and work cards. Do not use this for a passport or official ID."

## What the person does

1. Chooses **General photo**, adds a photo, and frames it. A hint says: "Leave room for your shoulders."
2. Picks an outfit from small pictures, or **No outfit**.
3. If no background colour is chosen yet, White is applied. An outfit always needs a plain background, because the person's own shoulders have to be hidden behind it.
4. The outfit lands at the neck, at a size that suits the head. The person can drag it, resize it from 50% to 200%, and tilt it up to 15 degrees either way. Arrow keys move it. **Fit again** returns it to the automatic position.
5. A brush tidies the join. **Show photo** brings back what is underneath, such as long hair over the jacket. **Show outfit** puts the outfit back. The existing size control and 20-step Undo cover these too.
6. Downloads the JPG.

If the photo is moved or resized, the background has to be applied again, as today. The chosen outfit is kept, and fitted again once the background is back.

## How it is put together

From back to front:

1. The chosen background colour.
2. The person, using the existing mask, **with their own clothes cleared at both sides of the neck.** Each outfit names two points where its collar meets the neck. Below and outside those points, the person is replaced by the background. The same happens from the jaw down, outside a line that runs from the edges of the jaw to the sides of the neck. The face itself is never cleared.
3. The outfit, on top.
4. Where **Show photo** has been painted, layers 1 and 2 show through, with nothing cleared.

The photo's own pixels are never resized. Only the outfit is.

**Automatic position:** find the narrowest part between the head and the shoulders in the person mask. On people who wear a collar this is the jaw, not the neck, so it is not where the outfit goes. Its width gives the height of the head, the height of the head gives the chin, and the collar goes just above the chin line at its sides. Long hair can hide the narrow part. If none is found, use the document's head guide.

**What stays:** some of the person's own collar can still show between the neck and the new collar. The existing **Remove** brush cleans it.

## Outfits

A dark suit with a tie, a dark blazer with a blouse, and a plain white shirt, each in a wider and a narrower cut. They are named by what they are, not "for men" or "for women": **Dark suit, wide** and **Dark suit, narrow**, for example.

Each picture must:

- be a photograph of real clothes, from the front, in soft even light, with nobody in it
- have a closed collar, since anything inside the collar shows the person's own neck
- show both shoulders completely, and reach at least one head height below the collar
- be a WebP with transparency, 1,600 px wide, and at most 250 KB
- be one the project may publish: our own photograph, CC0, or a licence that allows use inside a public web tool. Its source and licence go in `public/licenses/outfits.txt`.

Pictures come from this site only, and load when the outfit is first shown.

**The pictures do not exist yet.** The owner has to supply or approve them. Until at least one is in place, the outfit section does not appear at all.

## Not included

- Changing the face, hair, skin, or body.
- Matching the outfit to the light in the photo, or changing its colour.
- Uploading your own outfit picture.

## Failure looks like

- An outfit appears in a passport photo.
- The person's own collar or shoulders show beside the jacket.
- The face or hair changes without the person painting it.
