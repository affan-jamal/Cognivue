"""Measures a driver's face in a picture, and finds a phone in it."""

import math
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import mediapipe as mp
import numpy as np
import numpy.typing as npt
from mediapipe.tasks.python import BaseOptions, vision

MODELS = Path(__file__).resolve().parent.parent / "models"
# A passenger can be in the picture too. More faces cost time and are never the driver.
MAX_FACES = 2
# Far below what the page acts on, so that the limit is set in one place: app/static/watch.js.
UNLIKELY = 0.2
# How much of the picture around the head is searched for a phone, in heights of the face.
HEAD_SPACE = 2.4

Picture = npt.NDArray[np.uint8]


@dataclass(frozen=True)
class Face:
    eyes_closed: float
    mouth_open: float
    # Degrees. Right, up and clockwise as seen in the picture are positive.
    yaw: float
    pitch: float
    roll: float
    # Across and down as fractions of the picture, and depth on the same scale as across.
    points: list[list[float]]


@dataclass(frozen=True)
class Phone:
    score: float
    # Left, top, width and height as fractions of the picture.
    box: list[float]


def load(name: str) -> BaseOptions:
    # Read by Python: MediaPipe's own file loader fails on some Windows paths.
    return BaseOptions(model_asset_buffer=(MODELS / name).read_bytes())


def as_image(picture: Picture) -> Any:
    return mp.Image(image_format=mp.ImageFormat.SRGB, data=picture)


class FaceReader:
    def __init__(self) -> None:
        self._landmarker = vision.FaceLandmarker.create_from_options(
            vision.FaceLandmarkerOptions(
                base_options=load("face_landmarker.task"),
                num_faces=MAX_FACES,
                output_face_blendshapes=True,
                output_facial_transformation_matrixes=True,
            )
        )

    def read(self, picture: Picture) -> Face | None:
        """Measures the largest face, which is the one nearest to the camera."""
        found = self._landmarker.detect(as_image(picture))
        if not found.face_landmarks:
            return None
        faces = [np.array([(p.x, p.y, p.z) for p in face]) for face in found.face_landmarks]
        nearest = max(range(len(faces)), key=lambda i: float(np.prod(np.ptp(faces[i][:, :2], 0))))
        shapes = {shape.category_name: shape.score for shape in found.face_blendshapes[nearest]}
        yaw, pitch, roll = angles(np.asarray(found.facial_transformation_matrixes[nearest]))
        return Face(
            # The more open eye counts: a wink, or an eye the camera cannot see, is not sleep.
            eyes_closed=round(min(shapes["eyeBlinkLeft"], shapes["eyeBlinkRight"]), 3),
            mouth_open=round(shapes["jawOpen"], 3),
            yaw=yaw,
            pitch=pitch,
            roll=roll,
            points=faces[nearest].round(4).tolist(),
        )


class PhoneFinder:
    def __init__(self) -> None:
        self._detector = vision.ObjectDetector.create_from_options(
            vision.ObjectDetectorOptions(
                base_options=load("efficientdet_lite2_int8.tflite"),
                category_allowlist=["cell phone"],
                max_results=1,
                score_threshold=UNLIKELY,
            )
        )
        self._faces = vision.FaceDetector.create_from_options(
            vision.FaceDetectorOptions(base_options=load("blaze_face_short_range.tflite"))
        )

    def find(self, picture: Picture) -> Phone | None:
        """Finds the clearest phone in the whole picture or close to the driver's head."""
        found = [self._look(picture, 0, 0, *picture.shape[1::-1])]
        # The detector shrinks what it gets to 448 pixels. A phone at the ear is then too thin to
        # see, so the space around the head gets a look of its own.
        faces = self._faces.detect(as_image(picture)).detections
        if faces:
            face = max((face.bounding_box for face in faces), key=lambda box: box.height)
            x, y = face.origin_x + face.width / 2, face.origin_y + face.height / 2
            reach = face.height * HEAD_SPACE / 2
            corners = (x - reach, y - reach, x + reach, y + reach)
            found.append(self._look(picture, *map(int, corners)))
        return max((phone for phone in found if phone), key=lambda phone: phone.score, default=None)

    def _look(self, picture: Picture, left: int, top: int, right: int, low: int) -> Phone | None:
        height, width = picture.shape[:2]
        left, top, right, low = max(left, 0), max(top, 0), min(right, width), min(low, height)
        if right <= left or low <= top:
            return None
        part = np.ascontiguousarray(picture[top:low, left:right])
        found = self._detector.detect(as_image(part)).detections
        if not found:
            return None
        box = found[0].bounding_box
        # The detector may place a box partly outside what it was given.
        x1, x2 = (min(max(left + x, 0), width) for x in (box.origin_x, box.origin_x + box.width))
        y1, y2 = (min(max(top + y, 0), height) for y in (box.origin_y, box.origin_y + box.height))
        return Phone(
            score=round(found[0].categories[0].score, 3),
            box=[
                round(x1 / width, 4),
                round(y1 / height, 4),
                round((x2 - x1) / width, 4),
                round((y2 - y1) / height, 4),
            ],
        )


def angles(matrix: npt.NDArray[np.float64]) -> tuple[float, float, float]:
    """Yaw, pitch and roll of a head, from the matrix that places it in front of the camera."""
    turn = matrix[:3, :3] / np.linalg.norm(matrix[:3, :3], axis=0)
    # The columns say where the head's left-to-right, upward and forward directions point.
    yaw = math.atan2(turn[0, 2], turn[2, 2])
    pitch = math.asin(min(max(turn[1, 2], -1), 1))
    roll = math.atan2(-turn[1, 0], turn[1, 1])
    return round(math.degrees(yaw), 1), round(math.degrees(pitch), 1), round(math.degrees(roll), 1)
