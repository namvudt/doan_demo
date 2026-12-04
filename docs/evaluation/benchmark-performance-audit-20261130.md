# Phân tích process và hiệu năng benchmark — 30/11/2026

## Kết luận

Nút thắt lớn nhất hiện tại là **mất đúng ý câu hỏi giữa các bước, gọi thêm agent khi thiếu đầu vào bắt buộc, và cách chấm chưa phản ánh câu trả lời cuối**. Không có bằng chứng cho thấy cần tăng số agent, huấn luyện trọng số ngay, hoặc nới gate để tăng số câu `answered`.

Đợt này kiểm tra 4 job đã hoàn tất: **21 lần thử, 12 câu khác nhau, 100 request generation, 381.552 token có usage**. Sáu câu validation bị dùng lại ở v1/v2/v3; không được xem 21 lần thử là 21 mẫu độc lập. Job test mới có 6 câu, chỉ 2 câu trả lời cuối phù hợp tham chiếu qua đối chiếu kỹ thuật của trợ lý. Nhận xét này chưa phải accuracy do chuyên gia duyệt.

Không gọi thêm Gemini và không thay code sản phẩm trong lượt phân tích. Đã chạy lại phép đo offline, replay contract từ log và đo xử lý 6 ảnh. Một số request đọc công khai Wikipedia dùng để chẩn đoán retrieval; dừng khi gặp 403/429. Những lỗi đó không phải lỗi Gemini trong job đã lưu.

## Phạm vi và bằng chứng

- Kết quả đầy đủ: `reports/evaluation/jobs/*/shards/*/predictions.json`.
- Request/checkpoint: `predictions.run.json`; mỗi request có call ID, thời điểm bắt đầu/kết thúc, trạng thái và slot credential, không dùng giá trị khóa trong báo cáo.
- Phiên bản dataset: `75d72d93f12f40756e5dfa0775236d3d78483fa4` của `phunguyendinhkh/VietTravelVQA-v3`.
- Job test dùng `gemini-3.5-flash`, workflow `evidence-v5-relation-quotes`. Những số này lấy từ lần chạy đã lưu, không suy từ `.env` hiện tại.
- Các báo cáo trước: [6 câu test mới](viettravel-test-small-v1-analysis.md), [hồi quy validation](../viettravel-regression-results.md).
- Số đo tổng hợp và các phép tái hiện nằm trong `reports/evaluation/performance-audit-20261130/`, bị gitignore. Bản tổng hợp có engine/config/manifest hash từng job.

## 1. Luồng đang chạy và nơi tiêu tốn tài nguyên

```mermaid
flowchart TD
    A[Ảnh và câu hỏi] --> B[Validate ảnh và chuẩn hóa PNG]
    B --> C[Coordinator nhìn ảnh và tạo slots]
    C --> D[Visual quan sát và đề xuất ứng viên]
    D --> E{Ứng viên cần đối chiếu?}
    E -->|Có| F[Visual thêm một lượt]
    E -->|Không| G{Slot cần kiến thức?}
    F --> G
    G -->|Có| H[Retrieval và Knowledge]
    G -->|Không| I[Aggregator tạo bản nháp]
    H --> I
    I --> J[Judge nhìn lại ảnh và evidence]
    J --> K[Gate claims và coverage]
    K --> L{Có slot kiến thức chưa đủ?}
    L -->|Đủ điều kiện recovery| M[Search thêm nguồn mới]
    M -->|Có source ID mới| J
    L -->|Kết thúc| N[Renderer và API/UI]
    N --> O[Scorer benchmark]
```

Các lượt generation được gate tuần tự hóa, kể cả khi graph có nhiều worker. Điều này có chủ đích để giãn request. Không nên kỳ vọng tăng `parallel_workers` tự tăng throughput generation của job hiện tại. Sơ đồ mô tả profile accuracy đầy đủ; nhánh lỗi hoặc thiếu expert có thể kết thúc sớm.

| Job | Lần thử | Request | Token có usage | Request đầu → kết thúc | Tổng khoảng request đang thực hiện |
| --- | ---: | ---: | ---: | ---: | ---: |
| validation-small-v1 | 6 | 29 | 109.897 | 919,51 giây | 321,97 giây |
| validation-small-v2 | 6 | 29 | 117.747 | 945,48 giây | 327,86 giây |
| validation-relations-v3 | 3 | 17 | 68.801 | 585,73 giây | 301,89 giây |
| test-small-v1 | 6 | 25 | 85.107 | 1.058,40 giây | 673,03 giây |

Không kết luận phiên bản mới chậm hơn từ bảng này: tập câu, thời gian phản hồi provider và code/config không cố định giữa các job.

### Tách thời gian của test-small-v1

| Khoảng thời gian | Số đo | Cách hiểu |
| --- | ---: | --- |
| Request đầu → job kết thúc | 1.058,40 giây | Khoảng 17 phút 38 giây |
| Tổng khoảng request đang thực hiện | 673,03 giây, 63,59% | Gồm SDK serialize, upload/HTTP, provider và parse; chưa tách được thời gian inference thuần |
| Khoảng giữa các request | 384,53 giây, 36,33% | Gồm pacing, nghỉ giữa case, retrieval và công việc local; không phải toàn bộ thời gian lãng phí |
| Sau request cuối | 0,84 giây | Ghi/tổng hợp và kết thúc |
| Tổng wall time bên trong 6 case | 953,53 giây | Trung bình 158,92; trung vị 144,84; lâu nhất 336,34 giây |
| Tổng duration của logical model calls | 915,43 giây | Đã chứa thời gian đợi gate, không phải inference thuần |
| Logical calls trừ request intervals | 242,41 giây | Ước lượng phần đợi/local trong calls, không cộng lại vào wall time |
| Case time ngoài logical calls | 38,09 giây | Phần dư gồm retrieval, xử lý ảnh, graph, telemetry, v.v.; chưa có span đủ nhỏ để quy hết cho một thành phần |
| Wall time ngoài các case | Khoảng 104,87 giây | Phù hợp 5 khoảng nghỉ case × 20 giây và setup/checkpoint; mốc request đầu khác mốc case đầu nên đây là ước lượng |

Gate đợi bên trong `EvaluationGate.request()` (`core/evaluation_runtime.py:93`), và `_provider_call()` giữ lock trong lúc thực hiện (`:177`). Vì vậy dùng `calls[].duration` hoặc tổng duration node làm độ trễ inference sẽ sai; ở job cũ có nhánh chờ chồng nhau, tổng duration logical còn có thể lớn hơn wall time.

Nhịp bắt đầu request ở test: trung vị 30,003 giây, nhỏ nhất 29,991 giây do dao động đồng hồ/lập lịch. Không ghi nhận Gemini 429/503; có một 504 và một lỗi transport. **Không đề xuất giảm khoảng nghỉ trước khi xử lý các lượt gọi thừa và đo quota thật.** Google quy định quota theo project, không theo API key; đổi key cùng project không giải quyết quota. [Tài liệu rate limits](https://ai.google.dev/gemini-api/docs/rate-limits).

## 2. Token và latency theo từng agent

| Agent | Calls | Lỗi | Khoảng request thực hiện | Token có usage | Nhận xét |
| --- | ---: | ---: | ---: | ---: | --- |
| Coordinator | 6 | 0 | 105,56 giây | 19.694 | Nhìn ảnh lại dù Visual tiếp tục quan sát ảnh; cần kiểm tra giá trị tăng thêm của việc định danh sớm |
| Visual | 7 | 1 | 177,90 giây | 20.478 | Một call đối chiếu thêm ở bảo tàng; một ReadError ở câu màu |
| Knowledge | 1 | 1 | 87,58 giây | Không có usage khi lỗi | Retrieval có thể chạy mà không gọi model nếu không có source, nên 1 call không có nghĩa chỉ 1 case tra cứu |
| Aggregator | 5 | 0 | 48,04 giây | 7.985 | Sinh văn xuôi rồi Judge/renderer tạo lại; 9,38% token |
| Judge | 6 | 0 | 253,94 giây | 36.950 | 43,42% token và 37,73% khoảng request thực hiện; có review lại sau recovery |

Token được chia thành **51.707 input (60,76%), 26.884 thinking (31,59%), 6.516 output nhìn thấy (7,66%)**. Trong input, ảnh chiếm **19.324 token**; text là 32.383. Không ghi nhận cached token. Usage khi lỗi không được trả về không được tự coi là miễn phí hoặc bằng 0 về chi phí thực tế.

`thinking_level` đã có trong `RoleConfig` và được gateway chuyển tới Gemini (`core/config.py:35`, `core/gateway.py:215`). Snapshot của lần chạy để null cho các role, tức không cấu hình mức riêng; không có log xác nhận mức nội bộ thực dùng. Có thể thử `minimal/low` cho routing/aggregation, giữ Visual/Judge phù hợp độ khó. Đây là một thí nghiệm cần kiểm tra độ đúng, chưa phải tối ưu đã được chứng minh. Gemini 3.5 Flash có hỗ trợ các mức này. [Hướng dẫn chính thức 3.5 Flash](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/guides/gemini-3-5-flash).

Không chỉ giảm `max_output_tokens`: câu trả lời nhìn thấy chỉ là phần nhỏ tổng token, và giới hạn quá thấp có thể làm JSON bị cắt, kích hoạt retry hoặc mất claims. Judge hiện nhận query/original_question/comparison_question, draft, policy, evidence, candidate_support và các index ID (`workflow/accuracy.py:542`). Nên rút gọn phần trùng bằng cấu trúc có kiểm tra; không bỏ ID/quotation/slot cần để verify.

## 3. Các nguyên nhân giảm độ đúng và tăng công việc không hữu ích

### P0 — Sai loại slot và coverage làm báo đã trả lời dù đáp án bị mất

Case Chợ Đà Lạt hỏi **tỉnh**, nhưng slot bị gán `identity`. Aggregator và claim của Judge đã có “Lâm Đồng”; renderer loại claim identity và thay bằng câu nhận diện Chợ Đà Lạt. Kết quả `answered` nhưng không trả tỉnh.

Tái hiện offline từ chính review đã lưu:

- `validate_review_contract()` không báo lỗi.
- `check_claims()` giữ claim tỉnh ở trạng thái supported với evidence chỉ từ ảnh, `gate_errors=[]`.
- Bỏ toàn bộ claims, giữ assessment identity complete: contract vẫn hợp lệ; coverage vẫn có thể trả answered với `claim_ids=[]` nếu nhận diện được coi đã phủ slot.

Nguyên nhân ở `core/evidence.py:309`, `core/coverage.py:46`, `workflow/accuracy.py:655`, `:662`, `:748`. Biến `identity_covered` chung không kiểm tra giá trị thuộc tính mà từng slot hỏi. Validation v2 cũng có chiều ngược lại: slot nhận diện bị gọi là visual, claim identity bị bỏ khỏi văn bản cuối; case Bút Tháp bị nhận thành Keo. Trùng tên hạng di tích với tham chiếu không sửa được lỗi nhận nhầm chủ thể.

**Đề xuất:** bổ sung hợp đồng từng slot: `target_entity`, `attribute/relation`, `answer_type`, `evidence_requirement`, và `answer.value`/`short_answer`. Kiểm tra slot ↔ loại claim ↔ giá trị trả lời trước coverage và renderer. Mọi slot answered phải có giá trị thực được xuất ra. Nhận ra tên không thể hoàn thành câu hỏi tỉnh/quốc gia/xếp hạng.

Câu suy luận từ tiền đề người dùng cần kênh giả thiết riêng: “Theo các dữ kiện trong câu hỏi, …”. Không ép tra cứu lại mọi tiền đề nếu người dùng chỉ hỏi suy luận; cũng không biến tiền đề thành sự kiện bên ngoài đã được xác minh.

### P0 — Lỗi transport làm rớt câu đơn giản

Visual ở câu màu trắng gặp ReadError. `failure_info(httpx.ReadError(...))` tái hiện `internal_error`, `retryable=false`. `core/model_errors.py` thiếu nhóm ReadError, còn `_retryable()` của gateway cũng dùng một danh sách khác (`core/gateway.py:153`). Thêm nhãn retryable ở một chỗ thôi chưa sửa toàn bộ hành vi.

Evaluation cố định `transient_retries=0` (`core/evaluation_runtime.py:157`). Cần một bộ phân loại lỗi chung và **tối đa một retry request-level có cấu hình**, chạy qua gate, tính vào budget, checkpoint và deadline. Không replay cả case tự động khi chưa biết request trước đã thực hiện đến đâu; không đổi key khi gặp 429. Với 504 có thể retry hữu hạn cùng provider nếu đủ ngân sách, nhưng không đồng nhất với 503/high demand.

Một request Visual thành công được log 96,04 giây dù cấu hình timeout 90 giây. Chưa thể coi timeout SDK là hard wall deadline; cần đo/kiểm tra timeout tổng ở tầng điều phối và ghi rõ retry, queue wait, SDK/HTTP elapsed.

### P1 — Thiếu scope nhưng vẫn retrieval, recovery và Judge lại

Hai câu nearest dùng **11/25 request (44%), 41.464/85.107 token (48,72%) và 481,33/953,53 giây case time (50,48%)**. Cả hai kết thúc bằng hỏi bổ sung.

`nearest_scope_missing()` chỉ thấy marker “trong số” là trả false, dù không có danh sách điểm đến. Cần scope có **nội dung**: danh sách có tên, bán kính có giá trị, khu vực được giới hạn, hoặc context thực đã cung cấp. Ở câu Tràm Chim, cảnh ảnh chung cũng không đủ định danh; điều đó cần giữ bất định, không nới gate.

Ngoài hai câu đã chạy, census theo template có **78 câu nearest** trong test nhưng regex hiện chỉ nhận **76**. Hai diễn đạt “địa điểm **lân cận nhất**” bị bỏ sót. Trong 76 câu được regex nhận, 19 câu có marker scope; cần audit nội dung mới biết scope có thật, không tự coi cả 19 đều sai.

Recovery hiện chạy khi có slot kiến thức thiếu và `identity_resolved`/question_subject, rồi source ID mới có thể dẫn tới full review lại (`workflow/service.py:296`, `:351`). Nhưng plan có thể `identity_resolved=true` trong khi recognition gate vẫn unrecognized do cảnh chung. Nguồn mới ở Tràm Chim chỉ là đoạn tổng hợp du lịch, không chứng minh nearest.

**Đề xuất:** kiểm tra context bắt buộc trước retrieval/review thêm; vẫn trả phần ảnh có căn cứ. Chọn hành động theo cause: alias → canonicalize; thiếu danh sách → hỏi scope; nguồn thiếu relation → chỉ search nếu có truy vấn mới có thể bù đúng relation. Chỉ review lại khi có bằng chứng mới hữu ích cho slot thiếu, không chỉ source ID mới.

### P1 — Alias gây ambiguity giả và có thể làm passage rỗng

Hai tên “Bảo tàng Lịch sử **TP. Hồ Chí Minh**” và “… **Thành phố Hồ Chí Minh**” sinh hai candidate ID khác nhau. Visual chạy thêm một lượt nhưng vẫn unresolved; UI cho hai lựa chọn thực chất cùng địa điểm. Chuẩn hóa có kiểm soát trước khi tạo ID và dùng cùng canonical entity trong retrieval/claim binding.

Chẩn đoán đọc công khai, tại thời điểm kiểm tra:

- Tên canonical trả HTTP 200 và extract 6.739 ký tự, có/không `redirects=1` đều có text.
- Tên viết tắt trực tiếp trả missing page; thêm redirects không sửa được tên chưa có trang chuyển hướng.
- Search tên viết tắt tìm được trang canonical. Vì vậy không thể kết luận “Wikipedia không có dữ liệu”.

Tái hiện offline `relevant_passage()` bằng đoạn chứa tên canonical và câu hỏi đã lưu: required_terms là alias viết tắt → **0 ký tự**; required_terms là tên canonical → **115 ký tự**. `core/search.py:248` đòi exact entity terms khi title không match alias; `mentions()` không hiểu TP. = Thành phố. Đây là cơ chế có thể tạo `empty_passage` dù bài có text; chưa đủ chứng minh cả 6 source bị loại trong log đều vì cùng nguyên nhân.

Ưu tiên canonical alias và log nguyên nhân mất passage trước khi thêm crawler/provider khác. Nếu hỗ trợ redirects, tuân theo hợp đồng MediaWiki và lưu title/page/revision chuẩn. Giữ relation/quote gate. [MediaWiki query redirects](https://www.mediawiki.org/wiki/API:Query#Resolving_redirects), [TextExtracts](https://www.mediawiki.org/wiki/Extension:TextExtracts).

## 4. Ảnh và payload: chi phí phát sinh có thể giảm

`validate_image()` đổi ảnh hợp lệ sang PNG ở kích thước gốc (`core/images.py:22`); gateway gửi `image.convert('RGB')`. SDK cài local mặc định encode PIL image đó thành PNG (`google/genai/_transformers.py:253`).

Phép đo offline hai lượt/ảnh trên 6 input, không gọi model:

| Ảnh | JPEG gốc | PNG chuẩn hóa | Hệ số | Thời gian chuẩn hóa trung vị |
| --- | ---: | ---: | ---: | ---: |
| VN_005454 | 1,34 MB | 5,92 MB | 4,41× | 0,412 giây |
| VN_003555 | 0,16 MB | 1,07 MB | 6,54× | 0,094 giây |
| VN_002252 | 1,29 MB | 4,72 MB | 3,67× | 0,269 giây |
| VN_004794 | 3,03 MB | 14,29 MB | 4,71× | 1,210 giây |
| VN_002896 | 0,10 MB | 1,62 MB | 16,07× | 0,215 giây |
| VN_003300 | 2,27 MB | 9,88 MB | 4,36× | 0,594 giây |

MB ở đây là 1.000.000 byte. Thời gian CPU ảnh nhỏ hơn nhiều so với toàn job; ưu tiên payload truyền lặp và bộ nhớ, không tuyên bố đây là nguyên nhân chính của 17 phút. Input byte cap hiện kiểm tra trước chuyển đổi nên PNG có thể vượt cap ban đầu.

**Đề xuất:** tách ảnh gốc/evidence identity khỏi ảnh transport; cấu hình codec, quality, max dimensions và max encoded bytes. Bắt đầu bằng MIME/encoding rõ ràng, đo trước khi resize. Giữ ảnh gốc và tọa độ chuẩn hóa; OCR/đếm cần crop/độ phân giải riêng. Thay encoding không tự chứng minh giảm image tokens hoặc tăng accuracy; cần đo thật trên câu OCR/đếm/chữ nhỏ.

Coordinator, Visual, Judge đều nhận ảnh ở nhiều bước; tổng image input 19.324 token. Có thể thử router chỉ đọc câu hỏi cho tác vụ đơn giản hoặc perception cache theo ảnh, nhưng phải giữ dữ liệu ảnh độc lập với đáp án test. Không cache count/claim phụ thuộc câu hỏi như một đặc trưng chung cố định.

## 5. Protocol benchmark đang làm khó việc diễn giải kết quả

### Tập nhỏ là stress test, không đại diện toàn bộ test

| Nhóm | Test đầy đủ | Tỷ lệ test | Tỷ lệ 6 mẫu |
| --- | ---: | ---: | ---: |
| Original | 1.285 | 67,88% | 33,33% |
| KG | 430 | 22,72% | 33,33% |
| Graph | 178 | 9,40% | 33,33% |

Toàn bộ test có 1.893 câu/257 tên file ảnh. 78 câu thuộc các template nearest, nearest_province, nearest_category, tức 4,12%; tập nhỏ lại có 2/6 câu nearest. Không lấy tỷ lệ hỏi bổ sung hoặc latency tập nhỏ suy thành chất lượng toàn test. Vẫn nên dùng nhóm stress cân bằng để tìm lỗi, nhưng báo cáo riêng với nhóm lấy mẫu đại diện.

Toàn bộ 178 graph record có nhãn pending human review; 430 KG record cũng pending review. Hai câu nearest đã chạy dựa vào cạnh graph/distance ở metadata trong khi input chỉ có ảnh + question. Không đưa gold path vào model. Nếu thêm track có graph/context, phải công bố dữ liệu được phép dùng và tách khỏi nhãn/path dùng chấm. Không loại mẫu hồi tố chỉ vì hệ thống trả sai; báo cả end-to-end và phân nhóm chất lượng/đủ context đã xác định trước.

### Scorer không chấm cùng văn bản cuối

| Cách lấy đáp án cho cùng 6 case | Exact match | Token F1 |
| --- | ---: | ---: |
| Summary hiện tại, có thay bằng recognition.name | 16,67% | 25,60% |
| Đúng `final_response` mà người dùng nhận | 0% | 12,63% |

`scripts/evaluation_job.py:159` thay bằng tên nếu toàn slot identity. Datanla phù hợp về nghĩa nhưng câu nhận diện dài làm EM giảm; không thể kết luận nó sai chỉ vì raw text không trùng. Ngược lại, chấm riêng tên có thể bỏ qua lỗi mất đáp án ở renderer.

**Đề xuất:** API/result có `answer.value`/`short_answer` từng slot cùng explanation/citations riêng; chấm short answer cố định, giữ raw-final diagnostics và kiểm tra coverage. Báo thêm semantic correctness do người duyệt mù kết quả phiên bản, recognition precision, answerable coverage, false refusal, citation entailment và technical failure. Đánh giá tự động của Judge không phải ground truth.

### Exposure và nguồn dữ liệu cần đóng băng đầy đủ

Không có tên file ảnh trùng giữa các split, nhưng giao nguồn ảnh chuẩn hóa train–validation/train–test/validation–test lần lượt **13/35/5**; giao QID đã biết là **37/40/16**. Đây là nguy cơ trùng nguồn/thực thể, không tự chứng minh rò rỉ đáp án. Nhiều Original không có QID; không thể chỉ dùng row QID để khẳng định entity-disjoint.

Sáu case test mới vẫn chưa có trong `exposed_test_ids()` theo spec hiện tại, dù đã dùng để phân tích lỗi. Cần ledger append-only ghi loại exposure, case ID, image/source family, thời điểm và lý do; đóng băng danh sách vào job mới. Không sửa kết quả đã chạy để giả vờ đó vẫn là test chưa xem. Hai câu paraphrase dùng cho chẩn đoán rule trong lượt này cũng cần ghi query-exposure nếu dùng để tinh chỉnh tiếp.

Hash hiện có engine Python, manifest và config, nhưng policy YAML, provenance, catalog JSON và corpus không được băm đầy đủ theo nội dung. Resume có thể nhận dependency thay đổi mà không bị chặn. Cần snapshot/hash thêm tất cả dependency không chứa secret, scoring version, model resolved và SDK version; lưu nguồn/version thực dùng. Không băm hoặc ghi giá trị credential ra artifact.

## 6. Observability và khả năng mở rộng

- Summary đếm **1 failed case** nhưng có **2 case lỗi agent**. Cần tách whole-run failure, degraded case, node error, retrieval error, provider code và recovery; không đổi định nghĩa số cũ âm thầm.
- Log nên có `logical_call_id`, node/attempt, `gate_wait_seconds`, `sdk_request_seconds`, `retrieval_seconds`, `image_encode_seconds`, encoded bytes và token input/output/thought/image. Mốc interval hiện có không tách được mạng với inference provider; không đặt tên metric như đã đo được phần chưa quan sát.
- Thời gian job tối đa hiện kiểm tra giữa shards và reset mốc khi resume. “4 giờ” chưa là hard cap tích lũy. Cần lưu cumulative elapsed và kiểm tra ở case/request boundaries, có khoảng ngân sách đủ cho request đang chạy.
- Tổng hai file `predictions.json` của 6 mẫu là 550.909 byte; `summary.json` chỉ 1.799 byte. Phép đo `summarize(..., write=False)` đọc/tổng hợp predictions trong 20 lượt của audit có trung vị khoảng 5,97 ms, max 34,34 ms. Đây không phải nút thắt hiện tại. Với full test, runner quét lại shard đã có nhiều lần; incremental aggregates/append-only events sẽ đáng làm sau P0/P1.
- Telemetry có thể thêm overhead nhưng log chưa đủ để quy thời gian chậm cho LangSmith. Không tắt tracking khi chưa đo; giữ nội dung cần debug, tránh lặp payload không cần thiết và ghi overhead riêng.

Nếu chỉ tuyến tính hóa tốc độ 6 mẫu, 1.893 câu sẽ khoảng **92,8 giờ, 7.888 request và 26,85 triệu token có usage**. Đây là kịch bản lập ngân sách, **không phải dự báo**: nhóm nearest bị lấy nhiều hơn thực tế và provider biến động. Chưa khởi chạy job đầy đủ.

## 7. Kế hoạch khắc phục theo thứ tự

| Ưu tiên | Thay đổi | Tiêu chí chấp nhận |
| --- | --- | --- |
| P0.1 | Hợp đồng target/relation/answer value; slot ↔ claim ↔ renderer | Không slot answered nào chỉ dựa tên nhận diện để trả tỉnh/quốc gia/xếp hạng; giá trị trả lời phải có trong output |
| P0.2 | Bộ phân loại lỗi chung; request retry hữu hạn qua gate | ReadError đúng loại, tối đa 1 retry có cấu hình; 429 cooldown; mọi attempt được đếm; không replay case mù |
| P0.3 | Metrics phản ánh đúng đầu ra | Chấm short answer riêng và final contract; giữ stage errors kể cả run không failed |
| P1.1 | Actual scope preflight và recovery theo nguyên nhân | Marker rỗng không đủ scope; không search/review thêm để tìm một danh sách chưa được cung cấp |
| P1.2 | Canonical aliases dùng thống nhất | TP./Thành phố cùng bảo tàng không gây 2 candidate; các công trình khác địa phương vẫn riêng |
| P1.3 | Profile latency/payload và Judge context | Đo thời gian chờ riêng; schema/evidence ID/quote không mất sau rút gọn context |
| P1.4 | Freeze dependency và exposure ledger | Resume từ chối policy/catalog/corpus đổi; job mới không gọi test đã dùng tinh chỉnh là unseen |
| P2.1 | Nhánh đơn giản không cần Aggregator LLM | Thử tạo draft có cấu trúc trực tiếp; vẫn giữ verify; chỉ bật khi không giảm semantic/grounding trên dev |
| P2.2 | Router/thinking/image transport theo tác vụ | Cấu hình động, mặc định bảo toàn; kiểm tra riêng OCR/đếm/ảnh mờ trước khi mở rộng |
| P2.3 | Tối ưu checkpoint và summary full job | Append-only/incremental totals nhưng vẫn durable, lock an toàn và resume có kiểm soát |

Các trường `answer.value`, actual scope, retry riêng evaluation, transport image và exposure ledger là **thiết kế đề xuất**, chưa có đầy đủ trong config/code. Các knob đã có có thể dùng cho thử nghiệm: `roles.*.thinking_level`, `roles.*.max_output_tokens`, `accuracy.recognition.max_disambiguation_rounds`, `accuracy.max_recovery_rounds`, `accuracy.retrieval.*`, `EvaluationPolicy.request_spacing_seconds/case_spacing_seconds/max_provider_calls`. Không chỉnh mọi knob cùng một lượt rồi quy cải thiện cho một thay đổi.

### Thử nghiệm tiếp theo với chi phí nhỏ

1. **Replay offline** 12 case đã có: chuẩn hóa alias, contract, rendering, scope và metric. Tái hiện lỗi trước; assertion cho hành vi mong muốn sau sửa. Kiểm tra hai di tích cùng tên nhưng khác tỉnh không bị gộp; input prompt injection không biến thành nguồn/đáp án.
2. **Chạy 4 case phát triển sau sửa**, ưu tiên tỉnh từ tiền đề, màu bị ReadError, alias bảo tàng và nearest thiếu context. Job/version mới, giữ nguyên kết quả cũ. Đặt khoảng 32 request tối đa cho toàn job, concurrency generation 1, nghỉ 30 giây/request và 20 giây/case; giới hạn lỗi/retry/cooldown. Chọn budget cuối theo số call thực và xác thực config trước chạy.
3. **Ablation nhỏ**, lần lượt thử bỏ Aggregator, mức thinking nhẹ cho router, rồi transport image. Dùng cùng case/model/profile cơ sở, ghi wall + provider + wait + token + semantic/grounding; thứ tự/time provider có thể gây nhiễu. Savings đo ở một mẫu không là cam kết toàn benchmark.
4. **Sau khi đóng băng**, lấy 6–12 case mới chưa dùng tinh chỉnh, vừa có câu phân bố gần test vừa có nhóm khó được đánh dấu riêng. Cần đủ nhóm visual/quan hệ/nhận diện/đếm/chữ nhỏ để tránh chỉ tối ưu câu nearest. Nếu gặp 429 thì pause; không tự mở rộng full dataset.

Không cần thêm paid sample ngay để chứng minh các lỗi đã nêu: lỗi contract, alias, scope và ReadError đều tái hiện offline. Mẫu live tiếp theo có giá trị sau khi có bản sửa cần so sánh.

## 8. Tái tạo phép phân tích local

Từ thư mục `doan_demo`, hai script dưới đây chỉ đọc artifact và ghi kết quả audit, không gọi model:

```powershell
.venv/Scripts/python.exe reports/evaluation/performance-audit-20261130/audit_process.py
.venv/Scripts/python.exe reports/evaluation/performance-audit-20261130/offline_reproductions.py
```

- `process-metrics.json`: 4 job, từng case/agent, token và các khoảng thời gian.
- `offline-reproductions.json`: contract identity không claim, lỗi ReadError, scope rỗng, alias/canonical passage và hai paraphrase nearest bị bỏ sót.
- `reports/evaluation/jobs/viettravel-test-small-v1/image-preprocessing-profile.json`: hai lượt normalize mỗi ảnh, dung lượng và thời gian local.

Các kết quả JSON này không chứa API key. Script audit local bị gitignore; báo cáo Markdown có thể review/commit riêng khi được yêu cầu. Không commit/push hoặc tạo job mới trong lượt phân tích này.
