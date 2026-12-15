// Машинное зрение на устройстве: MediaPipe Tasks Vision из vendor/mediapipe (без сети).
// Лица (Face Landmarker, 478 точек), фигура (Pose Landmarker, 33 точки). Обработка пикселей — core/retouch.js.
(function () {
  const U = PX.U;
  const BASE = new URL('vendor/mediapipe/', location.href).href;
  PX.MP_BASE = BASE;
  let vision = null, fileset = null, landmarker = null, poser = null;

  PX.mpLoad = async () => {
    if (!vision) {
      vision = await import(BASE + 'vision_bundle.mjs');
      fileset = await vision.FilesetResolver.forVisionTasks(BASE + 'wasm');
    }
    return { vision, fileset };
  };

  async function getLandmarker() {
    if (landmarker) return landmarker;
    const { vision, fileset } = await PX.mpLoad();
    landmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: BASE + 'models/face_landmarker.task', delegate: 'CPU' },
      runningMode: 'IMAGE', numFaces: 6, minFaceDetectionConfidence: 0.4, minFacePresenceConfidence: 0.4,
    });
    return landmarker;
  }
  async function getPoser() {
    if (poser) return poser;
    const { vision, fileset } = await PX.mpLoad();
    poser = await vision.PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: BASE + 'models/pose_landmarker_full.task', delegate: 'CPU' },
      runningMode: 'IMAGE', numPoses: 4, minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5,
    });
    return poser;
  }

  // Лица: массив лиц, у каждого 478 точек {x,y} в долях кадра; слева направо — номера лиц стабильны
  async function detect(canvas) {
    const lm = await getLandmarker();
    const res = lm.detect(U.fit(canvas, 1280));
    const faces = (res.faceLandmarks || []).map((f) => f.map((p) => ({ x: p.x, y: p.y })));
    return faces.sort((a, b) => a[1].x - b[1].x);
  }
  // Фигуры: массив, у каждой 33 точки {x,y,v} (v — видимость 0..1)
  async function detectPose(canvas) {
    const pl = await getPoser();
    const res = pl.detect(U.fit(canvas, 1024));
    const list = (res.landmarks || []).map((f) => f.map((p) => ({ x: p.x, y: p.y, v: p.visibility == null ? 1 : p.visibility })));
    return list.sort((a, b) => a[0].x - b[0].x);
  }

  PX.beauty = { detect, detectPose };
})();
