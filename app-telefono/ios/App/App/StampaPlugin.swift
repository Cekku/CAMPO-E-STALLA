// Stampa (o salva in PDF dal dialogo di iPhone) una pagina HTML completa: la WebView di iPhone non stampa con window.print().
// Stesso nome e stessi parametri del plugin di Android (StampaPlugin.java): Stampa.html({ html, titolo, orizzontale }).
import UIKit
import Capacitor

@objc(StampaPlugin)
public class StampaPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "StampaPlugin"
    public let jsName = "Stampa"
    public let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "html", returnType: CAPPluginReturnPromise)]

    @objc func html(_ call: CAPPluginCall) {
        let html = call.getString("html") ?? ""
        let titolo = call.getString("titolo") ?? "Cecutti Hub"
        let orizzontale = call.getBool("orizzontale") ?? false
        DispatchQueue.main.async {
            let info = UIPrintInfo(dictionary: nil)
            info.outputType = .general
            info.jobName = titolo
            info.orientation = orizzontale ? .landscape : .portrait
            let stampa = UIPrintInteractionController.shared
            stampa.printInfo = info
            stampa.printFormatter = UIMarkupTextPrintFormatter(markupText: html)
            stampa.present(animated: true) { _, fatto, errore in
                if let errore = errore { call.reject(errore.localizedDescription) } else { call.resolve(["stampato": fatto]) }
            }
        }
    }
}

/// Finestra dell'app (la crea SceneDelegate.swift; anche Main.storyboard la nomina): la solita di Capacitor, più il plugin della stampa.
class ViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(StampaPlugin())
    }
}
