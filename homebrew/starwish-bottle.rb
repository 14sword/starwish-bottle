class StarwishBottle < Formula
  desc "Star Wish Bottle - AI Emotional Wellness PWA Web App"
  homepage "https://github.com/14sword/starwish-bottle"
  url "https://github.com/14sword/starwish-bottle.git", branch: "main"
  version "4.5.0"

  depends_on "node"
  depends_on "mongodb-community"

  def install
    # Copy project files to libexec
    libexec.install Dir["*"]
    
    # Run npm install during installation (production only for speed)
    cd libexec do
      system "npm", "install", "--production"
    end
    
    # Create bin runner script
    (bin/"starwish-bottle").write <<~EOS
      #!/bin/bash
      exec "#{libexec}/homebrew/starwish-bottle-launcher.sh" "$@"
    EOS
    chmod 0755, bin/"starwish-bottle"
  end

  service do
    run ["node", opt_libexec/"server.js"]
    keep_alive true
    working_dir opt_libexec
    log_path var/"log/starwish-bottle.log"
    error_log_path var/"log/starwish-bottle-err.log"
  end

  test do
    assert_match "starwish-bottle", shell_output("#{bin}/starwish-bottle --help", 1)
  end
end
