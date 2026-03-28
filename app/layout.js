import { JetBrains_Mono, Outfit } from "next/font/google"
import "./globals.css"

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-display",
})

const jetBrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
})

export const metadata = {
  title: "PythonJung: Playground for Python in the Browser",
  description:
    "A premium split-screen playground that runs live Python in the browser with Pyodide.",
}

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${outfit.variable} ${jetBrainsMono.variable}`}>
      <body>{children}</body>
    </html>
  )
}
