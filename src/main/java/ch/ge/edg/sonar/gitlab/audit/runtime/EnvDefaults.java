package ch.ge.edg.sonar.gitlab.audit.runtime;

import java.lang.reflect.AnnotatedElement;
import java.util.Map;
import org.jspecify.annotations.Nullable;
import picocli.CommandLine.IDefaultValueProvider;
import picocli.CommandLine.Model.ArgSpec;

/**
 * Le défaut des options marquées {@link FromEnv} : la variable lue dans l'environnement du {@link
 * Host}. Pour les autres options, rien : picocli garde leur {@code defaultValue}.
 */
final class EnvDefaults implements IDefaultValueProvider {

  private final Map<String, String> env;

  EnvDefaults(Map<String, String> env) {
    this.env = env;
  }

  @Override
  public @Nullable String defaultValue(ArgSpec argSpec) {
    // Pour une option annotée, picocli garde le champ ou la méthode comme userObject.
    if (argSpec.userObject() instanceof AnnotatedElement element) {
      FromEnv from = element.getAnnotation(FromEnv.class);
      if (from != null) return from.value().in(env);
    }
    return null;
  }
}
