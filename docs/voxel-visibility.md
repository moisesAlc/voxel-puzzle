# GP-12.1–3: standalone camera visibility
No gameplay integration. src/voxel-visibility.mjs operates on integer-centered unit cubes using a Map, and perspective camera data, without Three.js dependencies.
- createVoxelGrid(model.voxels) creates a compatible map; the game may pass its existing map directly.
- createView({position,target,up,fovY,aspect,near,far}) expects grid coordinates. The game centers its meshes by subtracting the model center; add that center to camera position and target before using this module.
- firstVoxelOnRay(grid,origin,end) traverses the segment using DDA; exact edge/corner contacts alone are ignored. Interior sample targets avoid ambiguous end boundaries.
- voxelVisibility(grid,voxel,view,{minSamples:3,earlyExit:false}) tests exposed front-facing faces, perspective frustum and occlusion, with 9 inset samples per face. At least 3 visible samples on any face qualify by default. This is an approximation, not exact projected area or a GPU pixel test. earlyExit returns partial counts.
- visibleVoxels(grid,view,{colors,minSamples}) supports filtering active colors. No cache; the caller can invalidate on camera or occupancy changes.
Tests: node --test tests/*.test.mjs. GP-12.4 must prove spatial solutions before gameplay integration. No performance benchmark, defeat rule, runtime camera integration or exact pixel coverage is claimed here.

## GP-12.3.1 regression diagnosis
The original fixture at camera x=1.6, z=8 produced zero visible front-face samples and nine visible lateral-face samples. This is geometrically correct: the occluder spans z=[1.5,2.5], x=[-.5,.5]. For a front-face sample s, the ray x at z is cameraX+(s-cameraX)*(8-z)/7.5. Comparing its interval over the occluder slab with the occluder's x interval gives independent expected counts 0,0,3,3,6,9 for camera x=0,1.6,2.4,-2.4,4.2,6.5. Separate fixtures isolate the threshold and frustum clipping. No visibility-engine or gameplay changes are required for this diagnosed failure.
