import json

import pytest
from utils import ServerPreset

URL = "/storage/settings"


@pytest.fixture
def server(tmp_path, monkeypatch):
    for name in ("XDG_CONFIG_HOME", "APPDATA"):
        monkeypatch.setenv(name, str(tmp_path))
    return ServerPreset.router()


def test_ui_settings_off_on_the_network(server, tmp_path):
    server.server_host = "0.0.0.0"
    server.start()
    assert server.make_request("GET", URL).body == {"writable": False}
    assert server.make_request("POST", URL, data={"theme": "dark"}).status_code == 403
    assert not (tmp_path / "llama" / "ui.json").exists()


@pytest.mark.parametrize("cors_origins", [None, "*", "localhost"])
def test_ui_settings_file(server, tmp_path, cors_origins):
    server.cors_origins = cors_origins
    server.start()
    file = tmp_path / "llama" / "ui.json"
    assert server.make_request("GET", URL).body == {"writable": True, "path": str(file), "settings": None}

    settings = {"theme": "dark", "temperature": 0.5, "unknownKey": True}
    res = server.make_request("POST", URL, data=settings)
    assert res.status_code == 200 and res.body["settings"] == settings
    assert json.loads(file.read_text()) == settings

    # a change made by hand comes back
    file.write_text('{"theme": "light"}')
    assert server.make_request("GET", URL).body["settings"] == {"theme": "light"}

    for body in (["theme"], {"theme": {"nested": True}}, {"theme": []}):
        assert server.make_request("POST", URL, data=body).status_code == 400
    for headers in ({"Origin": "https://example.com"}, {"Host": "example.com"}):
        assert server.make_request("GET", URL, headers=headers).status_code == 403
        assert server.make_request("POST", URL, data=settings, headers=headers).status_code == 403
    assert json.loads(file.read_text()) == {"theme": "light"}


def test_ui_settings_keep_symlink(server, tmp_path):
    server.cors_origins = "localhost"
    (tmp_path / "llama").mkdir()
    link = tmp_path / "llama" / "ui.json"
    try:
        link.symlink_to(tmp_path / "dotfiles.json")
    except OSError:
        pytest.skip("cannot create symlinks here")  # ty: ignore[too-many-positional-arguments]
    server.start()
    assert server.make_request("POST", URL, data={"theme": "dark"}).status_code == 200
    assert link.is_symlink() and json.loads((tmp_path / "dotfiles.json").read_text()) == {"theme": "dark"}
