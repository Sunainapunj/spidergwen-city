# 2.5D sprite route: exactly what is missing

You preferred transparent 2D sprites on a plane inside the 3D city. **The supplied project contains zero usable
character images** (see `ASSET_REPORT.md`), so no sprite renderer was built or faked. I implemented the 3D route
(`public/models/spidergwen.glb`) instead.

If you still want 2.5D, these are the images needed. Nothing in the repo can generate them honestly: the Maya rig would
have to be posed and rendered in Maya (or the new GLB posed in Blender) and exported with an alpha channel.

| # | Pose (character faces AWAY from the camera, back view) | Frames | Used when |
|---|---|---:|---|
| 1 | Hanging on a wall under a roof lip (the start pose) | 1 | Opening scene |
| 1b | Climbing a wall (up, sideways) | 4-6 | Climbing |
| 2 | Standing idle | 1 (2-4 loop) | Standing still |
| 3 | Walk cycle | 6-8 | Arrow keys |
| 4 | Run cycle | 6-8 | Shift |
| 5 | Jump / fall | 2 | Jumping |
| 6 | Web-shoot (right arm extended) | 2-3 | Firing the web |
| 7 | Swing (one hand up on the web) | 1-2 | Swinging |
| 8 | Landing crouch | 2-3 | Touch-down |

Format: PNG with a real alpha channel, the same canvas size for every frame (suggest 1024 x 1024, character about
900 px tall), feet at the bottom-centre of the canvas so one anchor works for every pose, even lighting, no shadow baked
in. A billboard also looks flat from the side, which matters during swings that curve around towers; that is the
main weakness of 2.5D here and the reason the 3D route is the better fit for this game.
