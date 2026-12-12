import Foundation
import WidgetKit

@_cdecl("camp_widget_directory")
public func directory() -> UnsafeMutablePointer<CChar>? {
    guard Bundle.main.bundleIdentifier == "com.cakeal.campnetlens",
          var url = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.com.cakeal.campnetlens")
    else { return nil }
    url.appendPathComponent("camp-quota", isDirectory: true)
    do {
        try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        var properties = URLResourceValues()
        properties.isExcludedFromBackup = true
        try url.setResourceValues(properties)
        return strdup(url.path)
    } catch { return nil }
}

@_cdecl("camp_widget_changed")
public func changed() {
    if #available(macOS 11, iOS 14, *) {
        WidgetCenter.shared.getCurrentConfigurations { result in
            if let configs = try? result.get(), configs.contains(where: { $0.kind == "CampNetQuota" }) {
                WidgetCenter.shared.reloadTimelines(ofKind: "CampNetQuota")
            }
        }
    }
}

@_cdecl("camp_widget_free")
public func releasePath(_ path: UnsafeMutablePointer<CChar>) {
    free(path)
}
