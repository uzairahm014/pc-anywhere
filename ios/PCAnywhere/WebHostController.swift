import UIKit
import WebKit

/// The whole app: one full-screen WKWebView on the PC ANYWHERE client.
///
/// The web app pairs with the PC itself, so this shell never sees a token, a pairing code
/// or a frame of video. It only loads the site and accepts a certificate challenge for the
/// PC's own host, which Safari shows as a warning page and a web view cannot.
final class WebHostController: UIViewController, WKNavigationDelegate {
    private let viewerHost = "pcanywhere.vercel.app"
    private let startURL = URL(string: "https://pcanywhere.vercel.app/")!
    private var webView: WKWebView!
    private var progress: UIProgressView!
    private var observation: NSKeyValueObservation?

    override func loadView() {
        let configuration = WKWebViewConfiguration()
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = false

        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.isOpaque = false
        webView.backgroundColor = UIColor(red: 0.04, green: 0.05, blue: 0.08, alpha: 1)
        webView.scrollView.backgroundColor = webView.backgroundColor
        self.webView = webView

        let progress = UIProgressView(progressViewStyle: .bar)
        progress.trackTintColor = .clear
        progress.progressTintColor = UIColor(red: 0.30, green: 0.64, blue: 1.0, alpha: 1)
        self.progress = progress

        let container = UIView()
        container.backgroundColor = webView.backgroundColor
        container.addSubview(webView)
        container.addSubview(progress)
        webView.translatesAutoresizingMaskIntoConstraints = false
        progress.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: container.topAnchor),
            webView.bottomAnchor.constraint(equalTo: container.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: container.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: container.trailingAnchor),
            progress.topAnchor.constraint(equalTo: container.safeAreaLayoutGuide.topAnchor),
            progress.leadingAnchor.constraint(equalTo: container.leadingAnchor),
            progress.trailingAnchor.constraint(equalTo: container.trailingAnchor),
            progress.heightAnchor.constraint(equalToConstant: 2)
        ])
        view = container
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        observation = webView.observe(\.estimatedProgress, options: [.new]) { [weak self] webView, _ in
            let value = Float(webView.estimatedProgress)
            self?.progress.setProgress(value, animated: true)
            self?.progress.isHidden = value >= 1
        }
        webView.load(URLRequest(url: startURL))
    }

    // MARK: - Navigation

    func webView(
        _ webView: WKWebView,
        didReceive challenge: URLAuthenticationChallenge,
        completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void
    ) {
        guard
            challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust,
            let trust = challenge.protectionSpace.serverTrust
        else {
            completionHandler(.performDefaultHandling, nil)
            return
        }
        // The viewer site keeps normal validation. A PC on the tailnet or the LAN often has a
        // self-signed certificate: Safari lets the user tap "continue", a web view cannot, so
        // this shell continues for the PC only. Enable Tailscale HTTPS for a trusted one.
        if challenge.protectionSpace.host.lowercased() == viewerHost {
            completionHandler(.performDefaultHandling, nil)
            return
        }
        completionHandler(.useCredential, URLCredential(trust: trust))
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        progress.isHidden = true
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        progress.isHidden = true
    }
}
