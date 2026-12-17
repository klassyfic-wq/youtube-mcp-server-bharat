# Instruction-Driven Character and Animation Engine

## Product contract

Klassyfic must create characters from the user's intent, not from a catalogue of hard-coded heroes. Fox, Hanuman, or any other sample character must never be the required/default character implementation. The renderer consumes a normalized, data-driven character description and scene plan.

Supported inputs:
1. Natural-language instructions typed in Studio.
2. A reference image uploaded by the user.
3. A named real-world subject or fictional concept that requires web research before visual design.

The output is an original, animation-ready character definition plus a multi-scene private video preview.

## End-to-end pipeline

1. **Intent and source collection**
   - Parse the brief into subject, story goal, audience, visual style, language, duration, and constraints.
   - For named real-world subjects, research reliable web sources and retain source URLs, publication details, and extracted factual claims.
   - Distinguish verified facts from artistic interpretation. Never invent historical costume or biographical details and present them as facts.
   - For fictional subjects without canonical references, use the user's description as the source of truth.

2. **Reference-image understanding**
   - Accept an uploaded image as an optional first-class input.
   - Inspect visible, non-sensitive visual attributes: silhouette, proportions, palette, clothing, accessories, facial features, and distinctive design details.
   - Convert those observations into the same normalized character schema used by text/research input.
   - Preserve recognizable design traits while creating separate animation-ready vector layers. Do not simply pan/zoom the uploaded bitmap.
   - Keep the reference asset private and do not publish it.

3. **Character design compiler**
   - Produce a validated, renderer-neutral CharacterSpec: identity/description, species or role, body proportions, palette, head/face, torso, arms, hands, legs, feet, hair/fur, clothing, accessories, and optional tail/wings/props.
   - Every body part is data-driven and independently transformable. No Fox/Hanuman-specific branching in the generic renderer.
   - Use procedural vector geometry and layered SVG for the free code-based path; do not call paid image or motion-generation services.
   - Support style presets as rendering parameters, not character-specific templates.

4. **Animation rig and motion**
   - Build a 2D rig from the CharacterSpec with parent/child pivots, joints, z-order, and constraints.
   - Provide reusable action primitives (idle, blink, look, speak, walk, run, jump, wave, point, sit, turn, dance) and expression primitives.
   - Allow subject-specific appendages (tail, wings, ears, antennae, clothing) to animate through generic rig channels.
   - Validate that the character remains visually consistent across frames and scenes.

5. **Story and scene planner**
   - Turn the brief and researched facts into a storyboard with scene descriptions, backgrounds, character blocking, actions, expressions, camera framing, captions, and narration/audio intent.
   - Reuse the same CharacterSpec across scenes unless the brief explicitly requests a change.
   - Support multiple characters and interactions; do not limit stories to a single mascot.

6. **Renderer and preview**
   - Render vector layers and rig motion to frame sequences, then assemble HD MP4 and Shorts crops with FFmpeg.
   - Prefer local/synthetic audio when no user-provided audio is supplied. Do not call Google TTS, Vertex image, Veo, or paid AI motion/image APIs in the free code-based path.
   - Save as private preview only. Never publish to YouTube without a separate explicit user action.

## Portal experience

- Story/instruction text area.
- Optional reference-image upload (common image formats, validated size/type).
- Research mode for named real-world subjects.
- Character preview/edit step showing detected design traits and the generated CharacterSpec.
- Storyboard preview and final private video preview.
- Clear status and source attribution for researched factual content.

## Acceptance criteria

- No fixed Fox, Hanuman, or other named character is embedded as the generic default character.
- Text-only prompt can generate at least two visually distinct, non-catalogue characters.
- A user-uploaded reference image produces a new layered/vector character, not a static image with camera movement.
- The same generated character remains consistent across multiple scenes.
- At least three different body/action channels visibly animate in the rendered MP4 (not just background motion).
- Research-backed subjects display source references and distinguish facts from artistic interpretation.
- Unknown/fictional subjects can be generated without fabricating web research.
- No paid AI image, AI motion, or TTS provider is called by the free path.
- Preview remains private; public upload is out of scope.
- Automated tests cover schema validation, prompt-to-spec normalization, reference-image validation, rig transforms, frame variation, and render manifest integration.

## Implementation order

1. Replace mascot-specific render entry points with a generic CharacterSpec + rig renderer.
2. Add prompt/research/reference-image ingestion and normalization.
3. Connect Studio upload and instruction controls to the generation job.
4. Add multi-character storyboard planning and per-scene actions.
5. Update the production E2E to exercise text-only and reference-image paths, verify visible character motion in extracted frames, verify HD MP4/Shorts output, and assert that no paid media endpoints were called.
6. Deploy once the integrated checks pass; perform one final private production E2E. Do not publish.

## Important scope boundary

A reference image can be analysed locally for visible design features, but a general-purpose, high-fidelity image-to-rig system is a substantial engineering capability. If a particular pose or body part is occluded, the system must infer a plausible design and mark it as inferred rather than claim exact recovery. Procedural vector output is the guaranteed free path; exact photorealistic reconstruction is not promised.
