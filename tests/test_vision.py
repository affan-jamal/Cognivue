from pathlib import Path

import numpy as np
import pytest
from PIL import Image, ImageOps

from app.vision import Face, FaceReader, PhoneFinder, angles

# driver.jpg: portrait of Samantha Cristoforetti by NASA, public domain.
# phone.jpg: "Concerned Phone Call", Unsplash, CC0. Both are scaled down from Wikimedia Commons.
PICTURES = Path(__file__).parent


@pytest.fixture(scope="module")
def reader() -> FaceReader:
    return FaceReader()


def read(reader: FaceReader, picture: Image.Image) -> Face:
    face = reader.read(np.array(picture.convert("RGB")))
    assert face
    return face


def test_turning_to_the_left_of_the_picture_is_negative(reader: FaceReader) -> None:
    assert read(reader, Image.open(PICTURES / "phone.jpg")).yaw < -20


def test_mirrored_picture_mirrors_the_head(reader: FaceReader) -> None:
    portrait = Image.open(PICTURES / "driver.jpg").rotate(-15)
    seen, mirrored = read(reader, portrait), read(reader, ImageOps.mirror(portrait))
    assert seen.yaw < -5 and seen.roll > 10
    assert mirrored.yaw == pytest.approx(-seen.yaw, abs=4)
    assert mirrored.roll == pytest.approx(-seen.roll, abs=4)
    assert mirrored.pitch == pytest.approx(seen.pitch, abs=4)


def test_tilted_head(reader: FaceReader) -> None:
    straight = Image.open(PICTURES / "driver.jpg")
    # Pillow turns pictures counterclockwise.
    change = read(reader, straight.rotate(-20)).roll - read(reader, straight).roll
    assert change == pytest.approx(20, abs=5)


def test_looking_up_is_positive() -> None:
    up = np.eye(4)
    up[1:3, 1:3] = [[0.8, 0.6], [-0.6, 0.8]]
    assert angles(up) == pytest.approx((0, 36.9, 0))


def test_the_nearest_face_is_the_driver(reader: FaceReader) -> None:
    near = Image.open(PICTURES / "driver.jpg").convert("RGB")
    far = near.resize((near.width // 2, near.height // 2))
    both = Image.new("RGB", (near.width + far.width, near.height), "gray")
    both.paste(far, (0, 0))
    both.paste(near, (far.width, 0))
    middle = np.mean([x for x, _, _ in read(reader, both).points]) * both.width
    assert middle > far.width


def test_phone_box_survives_the_look_around_the_head() -> None:
    picture = Image.open(PICTURES / "phone.jpg").convert("RGB")
    finder = PhoneFinder()
    seen = finder.find(np.array(picture))
    mirrored = finder.find(np.array(ImageOps.mirror(picture)))
    assert seen and mirrored
    assert mirrored.box[0] + mirrored.box[2] == pytest.approx(1 - seen.box[0], abs=0.08)
