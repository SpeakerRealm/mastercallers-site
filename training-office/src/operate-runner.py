"""Run an OPERATE brief under your local provider account. Python 3, no packages."""
import argparse
import getpass
import json
import os
from pathlib import Path
import sys
import urllib.error
import urllib.request

PROVIDERS = {
    "openai": ("https://api.openai.com/v1/chat/completions", "OPENAI_API_KEY"),
    "claude": ("https://api.anthropic.com/v1/messages", "ANTHROPIC_API_KEY"),
    "grok": ("https://api.x.ai/v1/chat/completions", "XAI_API_KEY"),
}


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def run(job, provider, model, key):
    url, _ = PROVIDERS[provider]
    headers = {"Content-Type": "application/json"}
    body = {"model": model, "messages": [{"role": "user", "content": job["brief"]}]}
    if provider == "claude":
        headers.update({"x-api-key": key, "anthropic-version": "2023-06-01"})
        body["max_tokens"] = 2048
    else:
        headers["Authorization"] = "Bearer " + key
        body["max_completion_tokens"] = 2048
    req = urllib.request.Request(url, data=json.dumps(body).encode(), headers=headers)
    with urllib.request.build_opener(NoRedirect()).open(req, timeout=120) as response:
        data = json.load(response)
    if provider == "claude":
        result = "\n".join(item["text"] for item in data["content"] if item["type"] == "text")
    else:
        result = data["choices"][0]["message"]["content"]
    if not isinstance(result, str) or not result.strip():
        raise ValueError("No text result returned")
    return {"project": job["project"], "brief": job["brief"], "provider": provider,
            "model": data.get("model", model), "result": result, "usage": data.get("usage", {})}


def vault():
    try:
        import keyring
    except ImportError:
        sys.exit("Install the optional keyring package to save a connection. A single run can use a hidden prompt.")
    # Only accept a system vault. Never fall back to plaintext credential files.
    backend = keyring.get_keyring()
    if not type(backend).__module__.startswith(("keyring.backends.macOS", "keyring.backends.Windows", "keyring.backends.SecretService")):
        sys.exit("No supported OS credential vault selected. Use an environment variable or the hidden prompt.")
    return backend


def manage_connection():
    parser = argparse.ArgumentParser(description="Manage an OPERATE key in this device's credential vault.")
    parser.add_argument("operation", choices=["connect", "disconnect", "connections"])
    parser.add_argument("provider", choices=PROVIDERS, nargs="?")
    args = parser.parse_args()
    backend = vault()
    if args.operation == "connections":
        for name in PROVIDERS:
            print(name, "connected" if backend.get_password("OPERATE", name) else "disconnected")
        return
    if not args.provider:
        parser.error("Choose a provider.")
    if args.operation == "connect":
        secret = getpass.getpass("Provider API key (saved only in this device's credential vault): ")
        if not secret.strip():
            parser.error("Empty key.")
        backend.set_password("OPERATE", args.provider, secret.strip())
    elif backend.get_password("OPERATE", args.provider):
        backend.delete_password("OPERATE", args.provider)
    print("Local connection updated.")


def main():
    if len(sys.argv) > 1 and sys.argv[1] in ("connect", "disconnect", "connections"):
        return manage_connection()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--vault", action="store_true", help="Use this device's saved OPERATE key")
    parser.add_argument("job", type=Path)
    parser.add_argument("provider", choices=PROVIDERS)
    parser.add_argument("model", help="An enabled chat model ID from your provider account")
    parser.add_argument("output", type=Path, help="New local result file")
    args = parser.parse_args()
    job = json.loads(args.job.read_text())
    if not isinstance(job["brief"], str) or not 0 < len(job["brief"]) <= 8000:
        parser.error("Invalid brief")
    url, variable = PROVIDERS[args.provider]
    print(f"Destination: {url}\nModel: {args.model}\nBilling: account owning {variable}\nBrief:")
    print(json.dumps(job["brief"], ensure_ascii=True))
    if input("Type RUN to send this brief and use your API billing: ") != "RUN":
        return
    key = vault().get_password("OPERATE", args.provider) if args.vault else os.environ.get(variable)
    key = key or getpass.getpass("Provider API key (hidden, this run only): ")
    # Reserve a new output path before making a billable request.
    with open(
            args.output, "x", encoding="utf-8", opener=lambda p, f: os.open(p, f, 0o600)) as out:
        json.dump(run(job, args.provider, args.model, key), out, indent=2)
    print("Result saved locally.")
    if job.get("token"):
        endpoint = job.get("endpoint", "")
        from urllib.parse import urlsplit
        url = urlsplit(endpoint)
        if url.scheme != "https" or url.username or url.password or url.path != "/api/operate-runner-result":
            sys.exit("Unexpected return address; import the result manually.")
        print("Upload the result and usage to " + json.dumps(endpoint) + "?")
        if input("Type SHARE to return it to your private classroom draft: ") == "SHARE":
            req = urllib.request.Request(endpoint, data=args.output.read_bytes(), headers={
                "Authorization": "Bearer " + job["token"], "Content-Type": "application/json"})
            with urllib.request.build_opener(NoRedirect()).open(req, timeout=30):
                print("Saved to classroom.")
    else:
        print("Import the result in your project when ready.")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, IndexError) as exc:
        sys.exit(f"Run incomplete ({type(exc).__name__}). Check provider usage before retrying.")
