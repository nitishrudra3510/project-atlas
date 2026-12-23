#!/usr/bin/env python3
"""Create a separate spreadsheet-safe copy of machine-exchange CSV exports."""

import argparse
import csv
import io
import os
import tempfile
from pathlib import Path


def sanitize_spreadsheet_cell(value: str) -> str:
    """Prefix dangerous leading formula/control characters without changing source data."""
    for character in value:
        if character in "\t\r\n":
            return "'" + value
        if character.isspace():
            continue
        return "'" + value if character in "=+-@" else value
    return value


def _spreadsheet_safe_csv(source: Path) -> bytes:
    with source.open(encoding="utf-8-sig", newline="") as stream:
        text = stream.read()
    reader = csv.reader(io.StringIO(text, newline=""), strict=True)
    rows = list(reader)
    if not rows:
        raise ValueError(f"CSV file is empty: {source}")
    headers = rows[0]
    output = io.StringIO(newline="")
    writer = csv.writer(output, lineterminator="\n")
    writer.writerow(headers)
    for line, row in enumerate(rows[1:], start=2):
        if len(row) != len(headers):
            raise ValueError(f"{source}:{line} has {len(row)} columns; expected {len(headers)}")
        writer.writerow([sanitize_spreadsheet_cell(value) for value in row])
    return output.getvalue().encode("utf-8")


def export_spreadsheet_safe(input_dir: Path, output_dir: Path, *, overwrite: bool = False) -> list[Path]:
    source_root = input_dir.resolve()
    destination_root = output_dir.resolve()
    if (
        source_root == destination_root
        or source_root in destination_root.parents
        or destination_root in source_root.parents
    ):
        raise ValueError("Input and output directories must be separate, non-nested paths")
    if not source_root.is_dir():
        raise ValueError(f"Input directory does not exist: {source_root}")

    sources = sorted(
        source
        for source in source_root.rglob("*.csv")
        if not any(part.startswith(".") for part in source.relative_to(source_root).parts)
    )
    if not sources:
        raise ValueError(f"No CSV files found in input directory: {source_root}")

    outputs = [(source, destination_root / source.relative_to(source_root)) for source in sources]
    if not overwrite:
        existing = [str(target) for _, target in outputs if target.exists()]
        if existing:
            raise FileExistsError(f"Refusing to overwrite existing spreadsheet-safe output: {existing[0]}")

    staged: list[tuple[Path, Path]] = []
    try:
        for source, target in outputs:
            target.parent.mkdir(parents=True, exist_ok=True)
            content = _spreadsheet_safe_csv(source)
            with tempfile.NamedTemporaryFile(dir=target.parent, prefix=f".{target.name}.", suffix=".tmp", delete=False) as stream:
                temporary = Path(stream.name)
                stream.write(content)
            staged.append((temporary, target))
        for temporary, target in staged:
            os.replace(temporary, target)
    finally:
        for temporary, _ in staged:
            temporary.unlink(missing_ok=True)
    return [target for _, target in outputs]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input_dir", type=Path, help="Machine-exchange CSV directory, normally research/")
    parser.add_argument("output_dir", type=Path, help="Separate destination directory for spreadsheet-safe copies")
    parser.add_argument("--overwrite", action="store_true", help="Replace files in the safe-output directory")
    arguments = parser.parse_args()
    for output in export_spreadsheet_safe(arguments.input_dir, arguments.output_dir, overwrite=arguments.overwrite):
        print(output)


if __name__ == "__main__":
    main()
