///usr/bin/env jbang "$0" "$@" ; exit $?
//JAVA 25
//DEPS com.fasterxml.jackson.core:jackson-databind:2.17.2
//DEPS com.opencsv:opencsv:5.9
//DEPS info.picocli:picocli:4.7.6
//DEPS org.yaml:snakeyaml:2.2
//DEPS org.jspecify:jspecify:1.0.0
//DEPS com.google.errorprone:error_prone_annotations:2.50.0
//SOURCES ../src/main/java/ch/ge/edg/sonar/gitlab/audit/**/*.java
//FILES ch/ge/edg/sonar/gitlab/audit/cli/doraproject/tokens.css=../viz/styles/tokens.css
//FILES ch/ge/edg/sonar/gitlab/audit/cli/doraproject/pages.css=../viz/styles/pages.css
//FILES ch/ge/edg/sonar/gitlab/audit/cli/doraproject/dora.css=../src/main/resources/ch/ge/edg/sonar/gitlab/audit/cli/doraproject/dora.css

// Entry point for `jbang dora/DoraProject.java`; the code is in src/main/java/ch/ge/edg/sonar/gitlab/audit/cli/doraproject/DoraProject.java.
public class DoraProject {
    public static void main(String[] args) {
        ch.ge.edg.sonar.gitlab.audit.cli.doraproject.DoraProject.main(args);
    }
}
