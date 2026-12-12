import SwiftUI
import WidgetKit

private let group = "group.com.cakeal.campnetlens"
private let kind = "CampNetQuota"

struct Entry: TimelineEntry {
    let date: Date
    let remaining: Double?
    let total: Double?
    let updated: Date?
    let note: String
}

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Entry {
        Entry(date: Date(), remaining: 24576, total: 40960, updated: Date(), note: "")
    }

    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
        completion(context.isPreview ? placeholder(in: context) : cached())
    }

    private var directory: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)?.appendingPathComponent("camp-quota")
    }

    private func cached() -> Entry {
        guard let dir = directory, let data = try? Data(contentsOf: dir.appendingPathComponent("quota.json")),
              let snapshot = try? JSONDecoder().decode(Quota.self, from: data) else {
            return Entry(date: Date(), remaining: nil, total: nil, updated: nil, note: "打开应用并保存账号")
        }
        return Entry(date: Date(), remaining: snapshot.remaining, total: snapshot.total,
                     updated: snapshot.updated.map { Date(timeIntervalSince1970: $0) }, note: snapshot.note)
    }

    private struct Quota: Decodable {
        let remaining: Double?
        let total: Double?
        let updated: Double?
        let note: String
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        // WidgetKit requests timelines only for installed widgets. Gallery snapshots are read-only.
        DispatchQueue.global(qos: .utility).async {
            guard let dir = directory else {
                completion(Timeline(entries: [cached()], policy: .never))
                return
            }
            let hours = dir.path.withCString { camp_quota_refresh($0) }
            let next = Date().addingTimeInterval(Double(max(1, min(hours, 12))) * 3600)
            completion(Timeline(entries: [cached()], policy: .after(next)))
        }
    }
}

struct QuotaView: View {
    let entry: Entry

    private var label: String {
        guard let mb = entry.remaining else { return "—" }
        return mb >= 1024 ? String(format: "%.2f GB", mb / 1024) : String(format: "%.0f MB", mb)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 7) {
            Label("剩余流量", systemImage: "wifi").font(.caption).foregroundStyle(.secondary)
            Text(label).font(.title.bold()).monospacedDigit().minimumScaleFactor(0.55).lineLimit(1)
            if let mb = entry.remaining, let total = entry.total, total > 0 {
                ProgressView(value: max(0, min(1, mb / total))).tint(.mint)
            }
            if !entry.note.isEmpty {
                Text(entry.note).font(.caption2).foregroundStyle(.secondary)
            }
            if let updated = entry.updated {
                Text(updated, style: .relative).font(.caption2).foregroundStyle(.secondary)
                    .accessibilityLabel("上次更新").accessibilityValue(Text(updated, style: .time))
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .containerBackground(.background, for: .widget)
    }
}

@main
struct CampNetQuota: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: Provider()) { entry in QuotaView(entry: entry) }
            .configurationDisplayName("校园网剩余流量")
            .description("查看当前账号的套餐余量和上次更新时间。")
            .supportedFamilies([.systemSmall, .systemMedium])
    }
}
