pluginManagement {
    repositories { google(); mavenCentral(); gradlePluginPortal() }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
        // NearPay's private repository. The token comes from GitHub Secrets, never from this file.
        maven {
            url = uri("https://git.nearpay.io/api/v4/projects/165/packages/maven")
            credentials(HttpHeaderCredentials::class) {
                name = "Private-Token"
                value = providers.environmentVariable("NEARPAY_MAVEN_TOKEN").getOrElse("")
            }
            authentication { create<HttpHeaderAuthentication>("header") }
            content {
                includeGroupByRegex("io\\.nearpay.*")
                includeGroup("local.libs") // card-reader libraries that the NearPay kit depends on
            }
        }
    }
}

rootProject.name = "AqiqPOS"
include(":app")
