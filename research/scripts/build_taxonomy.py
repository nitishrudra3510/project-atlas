import csv
import json
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "research" / "industries" / "taxonomy-source.json"
OUTPUT = ROOT / "research" / "industries"


def stable_id(kind: str, slug: str) -> str:
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"project-atlas:{kind}:{slug}"))


def write_csv(path: Path, headers: list[str], rows: list[dict[str, str]]) -> None:
    with path.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=headers, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def main() -> None:
    taxonomy = json.loads(SOURCE.read_text(encoding="utf-8"))
    industries = []
    subcategories = []
    industry_by_slug = {}

    for industry in taxonomy["industries"]:
        industry_id = stable_id("industry", industry["slug"])
        industry_by_slug[industry["slug"]] = industry_id
        industries.append(
            {
                "id": industry_id,
                "name": industry["name"],
                "slug": industry["slug"],
                "description": industry["description"],
            }
        )
        for subcategory in industry["subcategories"]:
            subcategories.append(
                {
                    "id": stable_id("subcategory", subcategory["slug"]),
                    "industry_id": industry_id,
                    "name": subcategory["name"],
                    "slug": subcategory["slug"],
                    "description": subcategory["description"],
                }
            )

    OUTPUT.mkdir(parents=True, exist_ok=True)
    write_csv(OUTPUT / "industries.csv", ["id", "name", "slug", "description"], industries)
    write_csv(
        OUTPUT / "subcategories.csv",
        ["id", "industry_id", "name", "slug", "description"],
        subcategories,
    )

    lines = [
        "# Project Atlas industry classification",
        "",
        f"Taxonomy version: {taxonomy['version']}. IDs are UUIDv5 values derived from the permanent industry/subcategory slug; preserve slugs and IDs when revising labels.",
        "",
        "A company's primary operating activity determines its primary classification. Add secondary classifications only when distinct revenue-generating activities are evidenced. The database join table currently has no primary/secondary flag; see the data dictionary and import guide before loading company classifications.",
        "",
        "The first group is a cross-cutting venture-support industry, not a company maturity tag. Startups should be classified by their actual operating sector unless they primarily provide startup-building services. The final group is residual and must not replace an unresolved classification.",
        "",
    ]
    for industry in taxonomy["industries"]:
        lines.extend(
            [
                f"## {industry['name']}",
                "",
                f"**Inclusion rule:** {industry['description']}",
                "",
                "| Subcategory | Inclusion criteria |",
                "| --- | --- |",
            ]
        )
        for subcategory in industry["subcategories"]:
            lines.append(f"| {subcategory['name']} | {subcategory['description']} |")
        lines.append("")

    (OUTPUT / "industry_classification.md").write_text("\n".join(lines), encoding="utf-8")
    print(f"Wrote {len(industries)} industries and {len(subcategories)} subcategories.")


if __name__ == "__main__":
    main()
