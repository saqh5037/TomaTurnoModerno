import { loadPlaylist } from "../lib/screenContent/playlistRepo.js";
import { SCREEN_CONTENT_CONFIG_KEY } from "../lib/screenContent/contracts.js";

function row(id, sortOrder, active = true) {
  return {
    id, sortOrder, active, kind: "image", imageSeconds: null, fileName: id.toString(16).padStart(32, "0") + ".png"
  };
}

function client(state, rows) {
  return {
    systemState: {
      async findUnique({ where }) {
        expect(where).toEqual({ key: SCREEN_CONTENT_CONFIG_KEY });
        return state;
      }
    },
    screenContentItem: {
      async findMany({ where }) {
        expect(where).toEqual({ active: true });
        return rows.filter((item) => item.active);
      }
    }
  };
}

test("uses defaults for missing config and reliably orders only active records", async () => {
  const rows = [row(4, 2), row(3, 1), row(1, 0, false), row(2, 1)];
  const { playlist, etag } = await loadPlaylist(client(null, rows));
  expect(playlist.config).toEqual({ enabled: true, graceSeconds: 10 });
  expect(playlist.items.map(({ id, imageSeconds }) => [id, imageSeconds])).toEqual([[2, 12], [3, 12], [4, 12]]);
  expect(etag).toMatch(/^"[a-f0-9]{32}"$/);
  expect((await loadPlaylist(client(null, [...rows].reverse()))).etag).toBe(etag);
});

test("disabled config hides rows and changes the ETag", async () => {
  const rows = [row(1, 0)];
  const enabled = await loadPlaylist(client(null, rows));
  const disabled = await loadPlaylist(client({ value: '{"enabled":false}' }, rows));
  expect(disabled.playlist).toEqual({ config: { enabled: false, graceSeconds: 10 }, items: [] });
  expect(disabled.etag).not.toBe(enabled.etag);
});

test("changes the ETag if projected media changes", async () => {
  const record = row(1, 0);
  const first = await loadPlaylist(client(null, [record]));
  const changed = await loadPlaylist(client(null, [{ ...record, imageSeconds: 20 }]));
  expect(changed.etag).not.toBe(first.etag);
});
