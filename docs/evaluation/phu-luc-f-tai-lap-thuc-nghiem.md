# PHỤ LỤC F. HƯỚNG DẪN TÁI LẬP THỰC NGHIỆM TRÊN VIETTRAVEL VÀ OWLVIZ

Phụ lục này hướng dẫn chạy lại hai bộ thực nghiệm đã trình bày trong luận văn: VietTravelVQA (1.893 mẫu kiểm thử) và OWLViz (248 mẫu). Toàn bộ mã nguồn đánh giá nằm trong một kho duy nhất, `doan_demo`, tại commit `0d21a2f8221abbf4bbfc1e3287ad35b652f7f791` (nhánh `eval/owlviz-transfer-analysis`). Riêng dữ liệu và bộ chấm gốc của OWLViz không nằm trong kho này; cách có được chúng nêu ở Mục F.2.

Mọi lệnh chạy từ thư mục gốc của kho `doan_demo`, dưới dạng `uv run --locked python -m scripts.<tên_tệp>`.

## F.1 Các tệp chính của kho mã

| Tệp/thư mục | Vai trò |
|---|---|
| `scripts/viettravel.py` | Tải và ghim VietTravelVQA theo revision cố định, tạo manifest |
| `scripts/evaluation_job.py` | Tạo, chạy, tiếp tục (`--resume`), tạm dừng và kiểm tra job theo shard; chứa hàm tính EM và Token F1 của VietTravel (`reference_agreement`) |
| `scripts/evaluate.py` | Chạy thử một số mẫu bằng `--limit`; chế độ `--demo` không gọi mô hình |
| `scripts/llm_semantic_eval.py` | Chấm Semantic Match bằng LLM judge; chứa prompt của judge |
| `scripts/owlviz_eval_248.py` | Chạy OWLViz ở chế độ `dev30` (30 mẫu phát triển) hoặc `full248` (toàn bộ 248 mẫu) |
| `scripts/benchmark_reporting.py` | Thống kê thô theo nhóm: EM, Token F1, lỗi kỹ thuật, nhóm mẫu đã từng lộ khi phát triển |
| `config/evaluation/` | Cấu hình mô hình theo vai trò, định nghĩa job, ngân sách và thời gian nghỉ giữa các lượt gọi |
| `config/evaluation/viettravel.yaml` | Ghim bộ dữ liệu `phunguyendinhkh/VietTravelVQA-v3` ở revision `75d72d93f12f40756e5dfa0775236d3d78483fa4` |
| `core/benchmark_answers.py` | Chỉ thị định dạng đáp án ngắn cho benchmark |
| `core/benchmark_results.py` | Định nghĩa "lỗi kỹ thuật" (`technical_failure`) |
| `workflow/service.py` | Đồ thị LangGraph dùng chung (`RunService.run`) cho cả hai bộ dữ liệu |
| `workflow/accuracy.py` | Dịch vụ bằng chứng của cấu hình multiagent VietTravel: quan sát, độ phủ, kiểm chứng (các cấu hình đơn mô hình tắt phần này) |
| `workflow/visual_inspection.py`, `core/visual_tools.py` | Luồng và bộ công cụ kiểm tra thị giác cho OWLViz: cắt phóng to, lưới đánh số, đếm, so sánh hai ảnh |
| `VizInspector/scripts/scorer.py` | Bộ chấm Exact Match gốc của OWLViz (kho `VizInspector`) |
| `tests/` | Kiểm thử hồi quy, chạy offline với mô hình giả |

Prompt không nằm trong một tệp duy nhất mà phân bố theo vai trò:

- `agents/coordinator.py`: prompt của Coordinator.
- `agents/experts.py`: prompt của Visual, Knowledge và Generation.
- `agents/review.py`: prompt của Aggregator và Judge.
- `core/benchmark_answers.py`: ba chỉ thị định dạng đáp án (`short`, `complete`, `adaptive_v3`).
- `workflow/accuracy.py`: prompt của bước quan sát và bước kiểm chứng trên VietTravel.
- `workflow/visual_inspection.py`: prompt của các công cụ đếm, đọc chữ, lưới và so sánh trên OWLViz.
- `scripts/llm_semantic_eval.py`: prompt của judge Semantic Match.

Ba hệ thống được so sánh trên mỗi bộ dữ liệu có cấu hình riêng trong `config/evaluation/`:

| Hệ thống | VietTravel | OWLViz |
|---|---|---|
| Single Flash | `viettravel-single-flash-job.yaml` | `gemini-3.5-flash` gọi trực tiếp, không qua luồng multiagent |
| Single Flash-Lite | `viettravel-single-flash-lite-job.yaml` | `gemini-3.5-flash-lite` gọi trực tiếp, không qua luồng multiagent |
| Multiagent | `viettravel-multiagent-full-v3-job.yaml` (profile `viettravel-multiagent-v3.yaml`) | `owlviz-multiagent-v1-hybrid.yaml` |

Cấu hình Hybrid của OWLViz gán `gemini-3.5-flash-lite` cho Coordinator, Knowledge và Generation, `gemini-2.5-flash-lite` cho Aggregator, và `gemini-3.5-flash` (mức suy luận `high`) cho Visual và Judge.

## F.2 Cài đặt

```powershell
git clone https://github.com/namvudt/doan_demo.git
cd doan_demo
git checkout --detach 0d21a2f8221abbf4bbfc1e3287ad35b652f7f791

# Python >= 3.12 và < 3.15; cần cài trước công cụ uv
uv sync --locked --group dev

# Chỉ cần khi chạy lại mô hình hoặc judge
Copy-Item .env.example .env
```

Các biến môi trường dùng khi gọi mô hình thật (điền trong `.env`):

- `GEMINI_API_KEY`, hoặc Vertex AI với `GEMINI_USE_VERTEX=true`, `VERTEX_PROJECT`, `VERTEX_LOCATION`, `VERTEX_CREDENTIALS_PATH` (mặc định `.secrets/vertex-sa.json`).
- Bước chấm Semantic Match (`scripts/llm_semantic_eval.py`) luôn dùng Vertex AI và đọc tệp service account ở `VERTEX_CREDENTIALS_PATH`.

**Dữ liệu OWLViz không công khai.** Bộ OWLViz không được phát hành mở; muốn có bộ dữ liệu (câu hỏi, đáp án chuẩn và ảnh) cần gửi yêu cầu cho nhóm tác giả: Nguyen, T., Nguyen, D., Nguyen, H., Luong, T., Dernoncourt, F., Hoang, L. D., & Lai, V. D. (2026). OWLViz: An Open-World Benchmark for Visual Question Answering. Proceedings of AAMAS 2026, Paphos, Cyprus. Mã chấm `scripts/scorer.py` và dữ liệu trong thực nghiệm này lấy từ gói `VizInspector` do nhóm tác giả cung cấp. Vì lý do trên, phụ lục chỉ nêu số liệu tổng hợp và mã định danh mẫu (ví dụ `owlviz_189`), không trích câu hỏi, đáp án chuẩn hay ảnh của bộ OWLViz.

Sau khi được cấp dữ liệu, đặt gói này vào thư mục `../VizInspector/`, cùng cấp với `doan_demo`, sao cho có `data/data_to_submit.csv`, `data/owlviz_manifest.json`, `data/images/` và `scripts/scorer.py`. Riêng VietTravelVQA là bộ dữ liệu công khai, được tải tự động ở revision đã ghim bằng `scripts/viettravel.py` (Mục F.3.1).

Kiểm tra cài đặt, không cần khóa API và không cần dữ liệu:

```powershell
uv run --locked pytest tests/test_visual_inspection_owlviz.py tests/test_benchmark_reporting.py `
  tests/test_benchmark_answer_policy.py tests/test_evaluation_job.py
```

Lệnh trên chạy 36 kiểm thử; cả 36 đều đạt khi thử trên bản xuất sạch của commit nêu ở đầu phụ lục. Toàn bộ bộ kiểm thử của kho chạy bằng `uv run --locked pytest`.

## F.3 Chạy thử và chạy đầy đủ

### F.3.1 VietTravel

Chuẩn bị dữ liệu (tải metadata và ảnh ở revision đã ghim; thư mục dữ liệu VietTravel cục bộ của chúng tôi chiếm khoảng 840 MB):

```powershell
uv run --locked python -m scripts.viettravel --split test --download-images
```

Chạy thử vài mẫu bằng `--limit`. Thay `--demo` bằng `--live` để gọi mô hình thật:

```powershell
uv run --locked python -m scripts.evaluate run `
  data/evaluation/viettravel/75d72d93f12f40756e5dfa0775236d3d78483fa4/test.json `
  --demo --allow-draft --limit 3 `
  --config config/evaluation/viettravel-single-flash.yaml `
  --policy config/evaluation/viettravel-full-pacing.yaml `
  --output reports/evaluation/smoke/predictions.json
```

Cờ `--allow-draft` là bắt buộc với lệnh này vì mọi mẫu trong manifest có trạng thái `draft` (đáp án tham chiếu là nhãn gốc của bộ dữ liệu, chưa được con người duyệt lại); kết quả của chế độ này không dùng để báo cáo độ chính xác chính thức. Chạy đầy đủ 1.893 mẫu dùng job theo shard, có thể tiếp tục sau khi bị gián đoạn:

```powershell
# 1. Tạo job (in ra thư mục job); thay tệp định nghĩa để chọn hệ thống
uv run --locked python -m scripts.evaluation_job create `
  --definition config/evaluation/viettravel-multiagent-full-v3-job.yaml

# 2. Chạy; thêm --resume để chạy tiếp các shard còn thiếu hoặc bị lỗi tạm thời (429/503)
uv run --locked python -m scripts.evaluation_job run --live <job-dir>
uv run --locked python -m scripts.evaluation_job run --live --resume <job-dir>

# 3. Theo dõi tiến độ
uv run --locked python -m scripts.evaluation_job status <job-dir>

# 4. Chấm Semantic Match sau khi job hoàn tất
uv run --locked python -m scripts.llm_semantic_eval <job-dir>
```

Muốn chạy lại trên một tập con đã ghim, thêm `--manifest <manifest.json>` vào lệnh `create`. Lượng gọi mô hình của multiagent lớn: khoảng 22.000 token mỗi mẫu, tổng cộng khoảng 42 triệu token cho 1.893 mẫu.

### F.3.2 OWLViz

```powershell
# Kiểm thử luồng công cụ thị giác (offline)
uv run --locked pytest tests/test_visual_inspection_owlviz.py

# Chạy thử trên 30 mẫu phát triển
uv run --locked python -m scripts.owlviz_eval_248 --mode dev30 `
  --config config/evaluation/owlviz-multiagent-v1-hybrid.yaml `
  --out-dir reports/evaluation/owlviz-dev30-hybrid --workers 2

# Chạy đầy đủ 248 mẫu
uv run --locked python -m scripts.owlviz_eval_248 --mode full248 `
  --config config/evaluation/owlviz-multiagent-v1-hybrid.yaml `
  --out-dir reports/evaluation/owlviz-hybrid-rerun --workers 2
```

Script OWLViz chưa có tham số `--limit`; muốn chạy ít mẫu thì dùng `--mode dev30`. Nếu chạy lại với cùng `--out-dir`, các mẫu đã thành công được giữ lại và chỉ chạy các mẫu còn thiếu hoặc lỗi; muốn chạy lại từ đầu thì dùng `--out-dir` mới. Đầu ra gồm `predictions.jsonl` và `summary_<mode>.json`. Thay `--config` bằng `owlviz-multiagent-v1.yaml` (toàn bộ Flash) hoặc `owlviz-multiagent-v1-flash-lite.yaml` (toàn bộ Flash-Lite) để chạy các cấu hình đối chiếu.

Hai hệ thống đơn mô hình trên OWLViz (Flash và Flash-Lite, 251 kết quả) và bước chấm Semantic Match cho OWLViz không có tệp lệnh tương ứng trong kho mã; kết quả thô của chúng có trong gói dữ liệu. [CẦN BỔ SUNG: tệp lệnh tương ứng nếu muốn tái lập hoàn toàn]

## F.4 Chuẩn hóa đáp án và quy tắc chấm điểm

**Exact Match trên VietTravel.** Câu trả lời và mỗi đáp án chấp nhận được chuẩn hóa bằng hàm `normalized_text` (`core/evidence.py`): đổi về chữ thường, thay `đ` thành `d`, tách dấu thanh theo Unicode NFKD rồi bỏ dấu, chỉ giữ các từ gồm chữ và số. Mẫu được tính đúng khi câu trả lời chuẩn hóa trùng khớp hoàn toàn với ít nhất một đáp án chấp nhận được.

**Token F1 trên VietTravel.** F1 tính trên tập từ (đếm lặp) của câu trả lời và của từng đáp án, sau cùng lấy giá trị lớn nhất theo các đáp án chấp nhận được.

**Exact Match chính thức trên OWLViz.** Dùng hàm `match_answer_with_gt` của bộ chấm gốc (`VizInspector/scripts/scorer.py`). Nếu đáp án chuẩn là số thì so sánh số; nếu là danh sách phân tách bằng dấu phẩy thì so sánh từng phần tử; còn lại thì so sánh chuỗi sau khi bỏ khoảng trắng, bỏ dấu câu và đổi về chữ thường. Đáp án chuẩn có nhiều phương án thì phân tách bằng `;` và chỉ cần khớp một phương án. Token F1 của OWLViz được tính trên các từ `\w+` đã đổi về chữ thường, lấy giá trị lớn nhất theo các phương án. Ngoài ra `owlviz_eval_248.py` ghi thêm `relaxed_option_em` (chấp nhận câu trả lời bắt đầu bằng chữ cái của phương án đúng, ví dụ `B.`); bảng kết quả trong luận văn dùng EM chính thức.

**Semantic Match.** Judge là `gemini-2.5-flash-lite` (nhiệt độ 0, không dùng thinking, đầu ra JSON theo schema, 20 mẫu mỗi lượt gọi). Judge nhận câu hỏi, các đáp án chuẩn và câu trả lời của hệ thống, rồi trả về `match` (đúng/sai) kèm lý do ngắn. Prompt yêu cầu: tính đúng nếu cùng đáp án thực chất dù diễn đạt ngắn hơn hoặc dài hơn, dùng từ đồng nghĩa hay cách viết số/ngày khác nhau; tính sai nếu nêu sai thực thể, số, ngày, địa điểm, trả lời đối tượng khác với câu hỏi, từ chối trả lời hoặc quá chung chung. Kết quả từng mẫu được ghi vào tệp `*.jsonl` trong thư mục `--out-dir` (mặc định `reports/evaluation/semantic-match-20261205`) và được dùng làm bộ nhớ đệm khi chạy lại.

**Lỗi kỹ thuật.** Một mẫu là lỗi kỹ thuật khi lượt gọi thất bại (`status = failed`), hoặc khi kết quả chưa được xác minh mà không phải đáp án trực tiếp hợp lệ (`core/benchmark_results.py`). Mẫu lỗi kỹ thuật được tính 0 điểm cho EM, F1 và Semantic Match, và vẫn nằm trong mẫu số.

## F.5 Kết quả tham chiếu để đối chiếu

Các giá trị sau là tỷ lệ phần trăm, tính trên toàn bộ mẫu của từng bộ (lỗi kỹ thuật nằm trong mẫu số).

| Bộ dữ liệu | Hệ thống | Số mẫu | EM | Token F1 | Semantic Match | Lỗi kỹ thuật |
|---|---|---:|---:|---:|---:|---:|
| VietTravel | Single Flash | 1.893 | 25,46 | 48,50 | 78,29 | 3 |
| VietTravel | Single Flash-Lite | 1.893 | 21,87 | 42,87 | 72,05 | 0 |
| VietTravel | Multiagent v3 (sau retry) | 1.893 | 24,04 | 50,12 | 79,56 | 0 |
| OWLViz | Single Flash | 248 | 31,45 | 36,74 | 40,32 | 0 |
| OWLViz | Single Flash-Lite | 248 | 20,56 | 25,86 | 34,68 | 0 |
| OWLViz | Multiagent Hybrid | 248 | 43,15 | 49,63 | 48,39 | 2 |

Cách tạo các số liệu này từ kết quả thô đã lưu:

- VietTravel: `reports/evaluation/semantic-match-20261205/summary_all.json`, nhóm `all_test` của từng job.
- OWLViz Multiagent Hybrid: `reports/evaluation/owlviz-multiagent-v1-hybrid-248-20261205/` (`predictions.jsonl`, `predictions.semantic.jsonl`, `summary_full248.json`).
- OWLViz đơn mô hình: `VizInspector/reports/owlviz-single-vertex-20261205/`. Thư mục này chứa 251 kết quả mỗi mô hình; bảng trên chỉ lấy 248 `case_id` trùng với tập của multiagent để so sánh cùng tập mẫu. Trên đủ 251 mẫu, Single Flash đạt EM 31,08 / F1 36,46 / Semantic 39,84 và Single Flash-Lite đạt EM 20,72 / F1 26,11 / Semantic 34,66.

Báo cáo tổng hợp và các biểu đồ tổng quan được đưa lên nhánh `main` của kho `doan_demo`, trong `docs/evaluation/`: tệp `evaluation-summary-20261205.md` và thư mục `figures/` (`fig4_1a`, `fig4_1b`, `fig4_2`, `fig4_3`, `fig4_4`). Vì OWLViz không công khai, các tệp này chỉ chứa số liệu tổng hợp và mã định danh mẫu; kết quả theo từng mẫu của OWLViz không được công bố. Mã nguồn để chạy lại nằm ở commit `0d21a2f` (nhánh `eval/owlviz-transfer-analysis`), chưa được gộp vào `main` vì `main` đang mang các thay đổi ứng dụng khác.

## F.6 Lưu ý khi đối chiếu kết quả

1. **Phiên bản mô hình thực tế.** Cấu hình yêu cầu `gemini-3.5-flash`, nhưng nhật ký cho thấy nhiều lượt gọi được nhà cung cấp phục vụ bằng `gemini-3.6-flash` (ghi ở trường `response_model_version`). Ở job Single Flash của VietTravel, toàn bộ 9.453 lượt gọi có ghi phiên bản đều là `gemini-3.6-flash`; ở job Multiagent v3 là 34.675 lượt `gemini-3.6-flash` và 1.391 lượt `gemini-3.5-flash`. Vì vậy chạy lại sau này có thể cho số liệu lệch nhẹ.
2. **Tính không tất định.** Luồng multiagent của OWLViz có tra cứu web (Google Search grounding) và mô hình sinh văn bản có tính ngẫu nhiên. Nhãn của nhóm 57 mẫu `lotforsale` (giá niêm yết, thuế) được chụp năm 2024–2025 và có thể đã thay đổi trên web.
3. **Lỗi kỹ thuật còn lại.** Hai mẫu `owlviz_189` và `owlviz_202` của OWLViz Hybrid bị cắt đầu ra ở nút `visual` (`MAX_TOKENS`) sau ba lần thử. Với VietTravel Multiagent v3, lượt chạy đầu có 25 mẫu lỗi kỹ thuật (EM 23,72, F1 49,41, Semantic 78,55); sau khi chạy lại riêng 25 mẫu này, số liệu ở bảng Mục F.5 không còn mẫu lỗi.
4. **Tập 248 và 251 mẫu của OWLViz.** `data_to_submit.csv` có 248 dòng, còn manifest có 251 mẫu; ba mẫu chênh lệch (`owlviz_109`, `owlviz_125`, `owlviz_127`) là câu hỏi so sánh hai ảnh. Việc ghép 248 dòng sang `case_id` dựa trên đối chiếu nội dung câu hỏi và URL ảnh, kèm ba trường hợp gán thủ công trong `scripts/owlviz_eval_248.py`.
5. **Nhóm mẫu "đã từng lộ".** Số mẫu thuộc nhóm `known_exposed` khác nhau giữa các hệ thống (161 ở Single Flash, 975 ở Multiagent v3) do dùng hai báo cáo lộ mẫu khác nhau, nên không dùng nhóm này để so sánh chéo giữa các hệ thống.
6. **Chạy lại bước chấm Semantic Match.** Script luôn khởi tạo client Vertex từ tệp service account, kể cả khi toàn bộ phán quyết đã có trong bộ nhớ đệm; vì vậy cần có tệp này để tính lại bảng Semantic Match, dù không phát sinh lượt gọi mới.
7. **Phạm vi so khớp.** EM và Token F1 là đối sánh chuỗi với đáp án tham chiếu. Với VietTravel, đáp án tham chiếu là nhãn gốc của bộ dữ liệu, chưa được con người duyệt lại, nên các chỉ số này không phải độ chính xác đã được xác minh; chênh lệch giữa EM và Semantic Match ở nhóm đáp án dài (từ 21 từ trở lên: EM bằng 0 ở cả ba hệ thống nhưng Semantic Match đạt từ 70,15% đến 86,77%) phản ánh đúng giới hạn này.
