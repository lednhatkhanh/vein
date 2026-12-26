package main

import (
	"bytes"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"net/http"
	"os"
	"sort"
	"sync"
	"sync/atomic"
	"time"
)

type result struct {
	Workload string  `json:"workload"`
	Requests uint64  `json:"requests"`
	Duration float64 `json:"duration_s"`
	RPS      float64 `json:"rps"`
	P50Ms    float64 `json:"p50_ms"`
	P95Ms    float64 `json:"p95_ms"`
	P99Ms    float64 `json:"p99_ms"`
	Errors   uint64  `json:"errors"`
}

func makeRequest(baseURL, workload string, seq uint64) (*http.Request, error) {
	switch workload {
	case "ping":
		return http.NewRequest("GET", baseURL+"/ping", nil)
	case "item":
		body := []byte(`{"name":"widget","count":42}`)
		req, err := http.NewRequest("POST", fmt.Sprintf("%s/items/%d", baseURL, (seq%1000)+1), bytes.NewReader(body))
		if err != nil {
			return nil, err
		}
		req.Header.Set("Content-Type", "application/json")
		return req, nil
	case "query-hit":
		var body []byte
		if seq%2 == 0 {
			body = []byte(`{"q":"vein","page":1}`)
		} else {
			body = []byte(`{ "page" : 1 , "q" : "vein" }`)
		}
		req, err := http.NewRequest("QUERY", baseURL+"/search", bytes.NewReader(body))
		if err != nil {
			return nil, err
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-Tenant", "bench")
		return req, nil
	case "query-miss":
		body := []byte(fmt.Sprintf(`{"q":"miss-%d"}`, seq))
		req, err := http.NewRequest("QUERY", baseURL+"/search", bytes.NewReader(body))
		if err != nil {
			return nil, err
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-Tenant", "bench")
		return req, nil
	default:
		return nil, fmt.Errorf("unknown workload: %s", workload)
	}
}

func pct(samples []int64, p float64) float64 {
	if len(samples) == 0 {
		return 0
	}
	idx := int(float64(len(samples)-1) * p)
	return float64(samples[idx]) / 1e6
}

func main() {
	baseURL := flag.String("url", "", "base URL")
	workload := flag.String("workload", "ping", "ping|item|query-hit|query-miss")
	concurrency := flag.Int("c", 16, "concurrency")
	warmup := flag.Duration("w", 1*time.Second, "warmup duration")
	duration := flag.Duration("d", 3*time.Second, "measure duration")
	flag.Parse()

	if *baseURL == "" {
		fmt.Fprintln(os.Stderr, "-url is required")
		os.Exit(2)
	}

	transport := &http.Transport{
		MaxIdleConns:        *concurrency * 2,
		MaxIdleConnsPerHost: *concurrency * 2,
		MaxConnsPerHost:     *concurrency * 2,
		DisableCompression:  true,
	}
	client := &http.Client{Transport: transport, Timeout: 5 * time.Second}

	// Prime cache once for query-hit.
	if *workload == "query-hit" {
		req, err := makeRequest(*baseURL, "query-hit", 0)
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		resp, err := client.Do(req)
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		_, _ = io.Copy(io.Discard, resp.Body)
		_ = resp.Body.Close()
		if resp.StatusCode != 200 {
			fmt.Fprintf(os.Stderr, "prime failed with status %d\n", resp.StatusCode)
			os.Exit(1)
		}
	}

	runPhase := func(dur time.Duration, record bool) (uint64, uint64, []int64) {
		var stop atomic.Bool
		var total atomic.Uint64
		var errs atomic.Uint64
		var seq atomic.Uint64
		perWorker := make([][]int64, *concurrency)
		var wg sync.WaitGroup
		wg.Add(*concurrency)
		for i := 0; i < *concurrency; i++ {
			go func(wid int) {
				defer wg.Done()
				var local []int64
				if record {
					local = make([]int64, 0, 4096)
				}
				for !stop.Load() {
					n := seq.Add(1)
					req, err := makeRequest(*baseURL, *workload, n)
					if err != nil {
						errs.Add(1)
						continue
					}
					t0 := time.Now()
					resp, err := client.Do(req)
					if err != nil {
						errs.Add(1)
						continue
					}
					_, _ = io.Copy(io.Discard, resp.Body)
					_ = resp.Body.Close()
					if resp.StatusCode != 200 {
						errs.Add(1)
						continue
					}
					total.Add(1)
					if record {
						local = append(local, time.Since(t0).Nanoseconds())
					}
				}
				if record {
					perWorker[wid] = local
				}
			}(i)
		}
		time.Sleep(dur)
		stop.Store(true)
		wg.Wait()
		if !record {
			return total.Load(), errs.Load(), nil
		}
		var all []int64
		for _, s := range perWorker {
			all = append(all, s...)
		}
		sort.Slice(all, func(i, j int) bool { return all[i] < all[j] })
		return total.Load(), errs.Load(), all
	}

	if *warmup > 0 {
		_, _, _ = runPhase(*warmup, false)
	}
	tStart := time.Now()
	count, errs, samples := runPhase(*duration, true)
	elapsed := time.Since(tStart).Seconds()

	out := result{
		Workload: *workload,
		Requests: count,
		Duration: elapsed,
		RPS:      float64(count) / elapsed,
		P50Ms:    pct(samples, 0.50),
		P95Ms:    pct(samples, 0.95),
		P99Ms:    pct(samples, 0.99),
		Errors:   errs,
	}
	b, _ := json.Marshal(out)
	fmt.Println(string(b))
	if errs > 0 || count == 0 {
		os.Exit(1)
	}
}
