package ch.ge.edg.sonar.gitlab.audit.runtime;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * Une option picocli dont le défaut est une variable du catalogue {@link Env}, lue dans l'{@code
 * env} du {@link Host} qui construit la ligne de commande ({@link Host#commandLine}). Remplace
 * {@code defaultValue = "${env:…}"}, que picocli résout par {@code System.getenv} et qu'aucun test
 * ne peut donc fixer.
 */
@Retention(RetentionPolicy.RUNTIME)
@Target({ElementType.FIELD, ElementType.METHOD})
public @interface FromEnv {

  /** La variable qui donne le défaut. */
  Env value();
}
