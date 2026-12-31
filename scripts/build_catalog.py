#!/usr/bin/env python3
"""Render train.html from catalog.json. The JSON file is the only course source."""

import html
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = json.loads((ROOT / "catalog.json").read_text())

HEADER = """<header class="top">
      <a class="mark" aria-label="MasterCallers" href="/">
        <svg viewBox="0 0 40 32" aria-hidden="true">
          <path d="M3 29V3l13 18" fill="none" stroke="currentColor" stroke-width="5.5" stroke-linecap="square" stroke-linejoin="miter"></path>
          <path d="M16 21 29 3v26" fill="none" stroke="#e2b15a" stroke-width="5.5" stroke-linecap="square" stroke-linejoin="miter"></path>
        </svg>
        <span>Master<span class="mark-rest">Callers</span></span>
      </a>
      <nav class="nav" aria-label="Main">
        <a href="/build.html">Build</a>
        <a href="/train.html" aria-current="page">Train</a>
        
        <a class="nav-cta" href="/contact.html">Talk to us</a>
      <a class="nav-login" href="https://mastercallers-training-office.orignial-spa-8509.chatgpt.site/login/student">Student login</a><a class="nav-login" href="https://mastercallers-training-office.orignial-spa-8509.chatgpt.site/login/admin">Admin login</a></nav>
    </header>"""


def esc(value):
    return html.escape(str(value), quote=True)


def money(course):
    amount = f"${course['price']:,}"
    unit = course.get("unit", "person")
    if unit == "team":
        return f"{amount} per team"
    if unit == "operator":
        return f"{amount} per operator"
    return f"{amount} per person"


def inquiry(course):
    return f"/contact.html?intent=train&course={course['id']}"


def action_label(course):
    if course.get("action") == "team":
        return "Request a team session"
    return "Ask about the next class"


def listing(course):
    featured = " is-featured" if course.get("featured") else ""
    duration = course["duration"]
    if course.get("totalHours"):
        duration = f"{duration} · {course['totalHours']}"
    return f"""
          <article class="course{featured}" id="listing-{esc(course['id'])}">
            <p class="course-kicker">{esc(course['level'])}</p>
            <h3>{esc(course['title'])}</h3>
            <p class="course-meta"><span>{esc(duration)}</span><span class="price">{esc(money(course))}</span></p>
            <p class="course-outcome">{esc(course['outcome'])}</p>
            <a class="view-class" href="#{esc(course['id'])}">View class</a>
          </article>"""


def detail(course, category):
    blocks = [
        f"<p><strong>Who it is for.</strong> {esc(course['audience'])}</p>",
        "<h3>What you will do</h3><ul>"
        + "".join(f"<li>{esc(item)}</li>" for item in course["does"])
        + "</ul>",
        f"<p><strong>What you take home.</strong> {esc(course['takeHome'])}</p>",
        f"<p><strong>Before you start.</strong> {esc(course['prereq'])}</p>",
    ]
    if course.get("weeks"):
        blocks.append(
            "<h3>The weeks</h3><ol class=\"weeks\">"
            + "".join(
                f"<li><strong>{esc(name)}</strong> {esc(body)}</li>"
                for name, body in course["weeks"]
            )
            + "</ol>"
        )
        blocks.append(
            f"<p>Meets four hours each week. {esc(course['totalHours'])} in total.</p>"
        )
    if course.get("agenda"):
        blocks.append(
            "<h3>The day</h3><table><tbody>"
            + "".join(
                f"<tr><th scope=\"row\">{esc(time)}</th><td>{esc(body)}</td></tr>"
                for time, body in course["agenda"]
            )
            + "</tbody></table>"
        )
    if course.get("cap"):
        blocks.append(f"<p><strong>Cap.</strong> {esc(course['cap'])}</p>")
    duration = course["duration"]
    if course.get("totalHours"):
        duration = f"{course['duration']} · {course['totalHours']}"
    return f"""
          <article class="course-detail" id="{esc(course['id'])}">
            <a class="back" href="#{esc(category['id'])}">Back to {esc(category['name'])}</a>
            <p class="course-kicker">{esc(course['level'])} · {esc(duration)}</p>
            <h2>{esc(course['title'])}</h2>
            <p class="price detail-price">{esc(money(course))}</p>
            <p class="course-outcome">{esc(course['outcome'])}</p>
            {''.join(blocks)}
            <a class="action action-dark" href="{esc(inquiry(course))}">{esc(action_label(course))}</a>
          </article>"""


def panel(category, courses):
    parts = []
    for course in courses:
        parts.append(listing(course))
        if course.get("noteAfter"):
            parts.append(f'<p class="entry-note">{esc(course["noteAfter"])}</p>')
    details = "".join(detail(course, category) for course in courses)
    options_selected = " selected" if category["id"] == "lab" else ""
    return f"""
        <section class="panel" id="{esc(category['id'])}" data-cat="{esc(category['id'])}">
          <header class="cat-intro">
            <p class="kicker">{esc(category['name'])}</p>
            <h2>{esc(category['summary'])}</h2>
          </header>
          <div class="course-list">
            {''.join(parts)}
          </div>
          {details}
        </section>""", f'<option value="{esc(category["id"])}"{options_selected}>{esc(category["name"])}</option>'


def main():
    by_cat = {item["id"]: [] for item in DATA["categories"]}
    for course in DATA["courses"]:
        by_cat[course["category"]].append(course)
    panels = []
    options = []
    nav = []
    for category in DATA["categories"]:
        panel_html, option_html = panel(category, by_cat[category["id"]])
        panels.append(panel_html)
        options.append(option_html)
        nav.append(
            f'<a href="#{esc(category["id"])}"><strong>{esc(category["name"])}</strong><span>{esc(category["summary"])}</span></a>'
        )
    page = f"""<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Training · MasterCallers</title>
    <meta name="description" content="Choose a MasterCallers class by what you want to leave with. Build an application, operate a voice system, or lead an AI rollout.">
    <meta name="theme-color" content="#f3eee6">
    <link rel="icon" type="image/svg+xml" href="/favicon.svg">
    <link rel="stylesheet" href="/styles.css">
    <link rel="stylesheet" href="/catalog.css">
    <link rel="stylesheet" href="/norcal.css">
  </head>
  <body class="catalog-page">
    <a class="skip" href="#catalog">Skip to classes</a>
    {HEADER}
    <section class="cat-hero">
      <p class="kicker">Train</p>
      <h1>What do you want to build or run?</h1>
      <p class="lede">Build a working application, learn to operate a voice system, or lead an AI rollout with your team. Choose a class by what you want to leave with.</p>
      <div class="hero-actions">
        <a class="action action-dark" href="#vacaville">January in Vacaville</a>
        <a class="action action-ghost" href="#catalog">Full catalog</a>
        <a class="action action-ghost" href="/contact.html?intent=train">Find training for my team</a>
      </div>
      <p class="alt-path"><a href="/diagnostics/index.html">Or take the written diagnostic</a></p>
    </section>
{(ROOT / 'partials/norcal-training.html').read_text()}
{(ROOT / 'vacaville.html').read_text()}
    <div class="catalog" id="catalog">
      <div class="cat-nav">
        <label for="cat-select">Category</label>
        <select id="cat-select" aria-label="Choose a category">
          {''.join(options)}
        </select>
        <nav class="cat-links" aria-label="Class categories">
          {''.join(nav)}
        </nav>
      </div>
      <div class="cat-panels">
        {''.join(panels)}
      </div>
    </div>
{(ROOT / 'partials/norcal-footer.html').read_text()}
    <script src="/catalog.js"></script>
    <script src="/catalog-ui.js"></script>
    <script src="/training-office-link.js"></script>
  <script src="/january.js" defer></script>
  </body>
</html>
"""
    (ROOT / "train.html").write_text(page)
    (ROOT / "catalog.js").write_text(
        "/* Generated from catalog.json. Do not edit by hand. */\n"
        "window.MC_CATALOG = "
        + json.dumps(DATA, ensure_ascii=False)
        + ";\n"
    )
    print(f"wrote {len(DATA['courses'])} courses")


if __name__ == "__main__":
    main()
