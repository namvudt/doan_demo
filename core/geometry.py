"""Explicit normalized image geometry with adapters for public list contracts."""

from pydantic import BaseModel, ConfigDict, Field, model_validator


class BBox(BaseModel):
    """Immutable root-image coordinates; invalid scales or order are never guessed."""

    model_config = ConfigDict(extra="forbid", frozen=True, strict=True, allow_inf_nan=False)

    xmin: float = Field(ge=0, le=1)
    ymin: float = Field(ge=0, le=1)
    xmax: float = Field(ge=0, le=1)
    ymax: float = Field(ge=0, le=1)

    @model_validator(mode="after")
    def positive_area(self):
        if self.xmin >= self.xmax or self.ymin >= self.ymax:
            raise ValueError("BBox requires xmin < xmax and ymin < ymax")
        return self

    @classmethod
    def from_list(cls, value):
        if not isinstance(value, (list, tuple)) or len(value) != 4:
            raise ValueError("BBox requires four normalized x1,y1,x2,y2 coordinates")
        return cls(xmin=value[0], ymin=value[1], xmax=value[2], ymax=value[3])

    @classmethod
    def coerce(cls, value):
        if isinstance(value, cls):
            return value
        if isinstance(value, dict):
            return cls.model_validate(value)
        return cls.from_list(value)

    def to_list(self):
        return [self.xmin, self.ymin, self.xmax, self.ymax]

    def area_fraction(self):
        return (self.xmax - self.xmin) * (self.ymax - self.ymin)

    def map_local(self, local):
        """Map crop-local normalized coordinates back to this box's root image."""
        local = self.coerce(local)
        width, height = self.xmax - self.xmin, self.ymax - self.ymin
        return BBox(
            xmin=self.xmin + local.xmin * width,
            ymin=self.ymin + local.ymin * height,
            xmax=self.xmin + local.xmax * width,
            ymax=self.ymin + local.ymax * height,
        )
