package main

import (
	"crypto/rand"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"hash/fnv"
	"io"
	"net/http"
	"os"
	"sort"
	"strconv"
	"strings"
	"sync"
)

type itemInput struct {
	Name  string `json:"name"`
	Count *int64 `json:"count"`
}

type itemOutput struct {
	ID    uint64 `json:"id"`
	Name  string `json:"name"`
	Count int64  `json:"count"`
}

type searchInput struct {
	Q string `json:"q"`
}

type searchOutput struct {
	Query   string   `json:"query"`
	Count   int      `json:"count"`
	Matches []string `json:"matches"`
}

type cachedResp struct {
	body []byte
	etag string
}

type queryCache struct {
	mu      sync.RWMutex
	entries map[string]cachedResp
	max     int
	seed    uint64
}

func newQueryCache(max int) *queryCache {
	var b [8]byte
	_, _ = rand.Read(b[:])
	return &queryCache{
		entries: make(map[string]cachedResp, 256),
		max:     max,
		seed:    binary.LittleEndian.Uint64(b[:]),
	}
}

func canonicalize(v any) ([]byte, error) {
	switch t := v.(type) {
	case map[string]any:
		keys := make([]string, 0, len(t))
		for k := range t {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		var sb strings.Builder
		sb.WriteByte('{')
		for i, k := range keys {
			if i > 0 {
				sb.WriteByte(',')
			}
			kb, err := json.Marshal(k)
			if err != nil {
				return nil, err
			}
			vb, err := canonicalize(t[k])
			if err != nil {
				return nil, err
			}
			sb.Write(kb)
			sb.WriteByte(':')
			sb.Write(vb)
		}
		sb.WriteByte('}')
		return []byte(sb.String()), nil
	case []any:
		var sb strings.Builder
		sb.WriteByte('[')
		for i, el := range t {
			if i > 0 {
				sb.WriteByte(',')
			}
			vb, err := canonicalize(el)
			if err != nil {
				return nil, err
			}
			sb.Write(vb)
		}
		sb.WriteByte(']')
		return []byte(sb.String()), nil
	default:
		return json.Marshal(t)
	}
}

func (c *queryCache) key(tenant string, canon []byte) (string, string) {
	h := fnv.New64a()
	var sb [8]byte
	binary.LittleEndian.PutUint64(sb[:], c.seed)
	_, _ = h.Write(sb[:])
	_, _ = h.Write([]byte(tenant))
	_, _ = h.Write([]byte{0})
	_, _ = h.Write(canon)
	sum := h.Sum64()
	k := tenant + "\x00" + string(canon)
	return k, fmt.Sprintf("\"%d\"", sum)
}

func (c *queryCache) get(k string) (cachedResp, bool) {
	c.mu.RLock()
	v, ok := c.entries[k]
	c.mu.RUnlock()
	return v, ok
}

func (c *queryCache) set(k string, v cachedResp) {
	c.mu.Lock()
	if len(c.entries) >= c.max {
		clear(c.entries)
	}
	c.entries[k] = v
	c.mu.Unlock()
}

func isJSONContentType(ct string) bool {
	if ct == "" {
		return false
	}
	base, _, _ := strings.Cut(ct, ";")
	return strings.EqualFold(strings.TrimSpace(base), "application/json")
}

func main() {
	port := os.Getenv("PORT")
	if port == "" {
		port = os.Getenv("VEIN_PORT")
	}
	if port == "" {
		port = "8091"
	}

	qc := newQueryCache(4096)
	mux := http.NewServeMux()
	pingBody := []byte(`{"status":"ok"}`)

	mux.HandleFunc("GET /ping", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(pingBody)
	})

	mux.HandleFunc("POST /items/{id}", func(w http.ResponseWriter, r *http.Request) {
		id, err := strconv.ParseUint(r.PathValue("id"), 10, 64)
		if err != nil {
			http.Error(w, `{"code":"invalid_path_param"}`, http.StatusBadRequest)
			return
		}
		if !isJSONContentType(r.Header.Get("Content-Type")) {
			http.Error(w, `{"code":"unsupported_media_type"}`, http.StatusUnsupportedMediaType)
			return
		}
		var in itemInput
		dec := json.NewDecoder(io.LimitReader(r.Body, 1<<20))
		if err := dec.Decode(&in); err != nil {
			http.Error(w, `{"code":"invalid_json"}`, http.StatusUnprocessableEntity)
			return
		}
		if strings.TrimSpace(in.Name) == "" || len(in.Name) > 128 || in.Count == nil || *in.Count < 0 {
			http.Error(w, `{"code":"invalid_item"}`, http.StatusUnprocessableEntity)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(itemOutput{ID: id, Name: in.Name, Count: *in.Count})
	})

	mux.HandleFunc("/search", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "QUERY" {
			http.Error(w, `{"code":"method_not_allowed"}`, http.StatusMethodNotAllowed)
			return
		}
		if !isJSONContentType(r.Header.Get("Content-Type")) {
			http.Error(w, `{"code":"unsupported_media_type"}`, http.StatusUnsupportedMediaType)
			return
		}
		raw, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
		if err != nil {
			http.Error(w, `{"code":"invalid_body"}`, http.StatusBadRequest)
			return
		}
		var generic any
		if err := json.Unmarshal(raw, &generic); err != nil {
			http.Error(w, `{"code":"invalid_json"}`, http.StatusBadRequest)
			return
		}
		canon, err := canonicalize(generic)
		if err != nil {
			http.Error(w, `{"code":"invalid_json"}`, http.StatusBadRequest)
			return
		}
		tenant := r.Header.Get("X-Tenant")
		if tenant == "" {
			tenant = "default"
		}
		ck, etag := qc.key(tenant, canon)
		if hit, ok := qc.get(ck); ok {
			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("Cache-Control", "private")
			w.Header().Set("ETag", hit.etag)
			_, _ = w.Write(hit.body)
			return
		}
		var in searchInput
		if err := json.Unmarshal(canon, &in); err != nil {
			http.Error(w, `{"code":"invalid_search"}`, http.StatusUnprocessableEntity)
			return
		}
		body, _ := json.Marshal(searchOutput{
			Query:   in.Q,
			Count:   2,
			Matches: []string{"alpha", "beta"},
		})
		entry := cachedResp{body: body, etag: etag}
		qc.set(ck, entry)
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "private")
		w.Header().Set("ETag", etag)
		_, _ = w.Write(body)
	})

	addr := "127.0.0.1:" + port
	if err := http.ListenAndServe(addr, mux); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
